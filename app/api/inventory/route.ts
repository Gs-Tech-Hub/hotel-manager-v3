/**
 * GET /api/inventory
 * Get all inventory items with optional filtering
 * 
 * Query Parameters:
 * - page: number (default: 1)
 * - limit: number (default: 10)
 * - inventoryTypeId: string
 * - category: string (e.g., drinks, supplies, equipment, linens)
 * - itemType: string
 * - location: string
 * - search: string (search by name or SKU)
 * - lowStock: boolean (only show low stock items)
 * - expired: boolean (only show expired items)
 * - departmentId: string (filter by department for quantity display)
 */

import { NextRequest } from 'next/server';
import { inventoryItemService } from '@/services/inventory.service';
import { sendSuccess, sendError } from '@/lib/api-handler';
import { prisma } from '@/lib/auth/prisma';
import { extractUserContext, loadUserWithRoles } from '@/lib/user-context';
import { checkPermission, type PermissionContext } from '@/lib/auth/rbac';
import { mapDeptCodeToCategory } from '@/lib/utils';
import { ErrorCodes } from '@/lib/api-response';
import { StockService } from '@/services/stock.service';

const stockService = new StockService();

export async function GET(req: NextRequest) {
  try {
    // Check authentication and permissions
    const ctx = await extractUserContext(req);
    if (!ctx.userId) {
      return sendError(ErrorCodes.UNAUTHORIZED, 'Not authenticated');
    }

    const userWithRoles = await loadUserWithRoles(ctx.userId);
    if (!userWithRoles) {
      return sendError(ErrorCodes.FORBIDDEN, 'User not found');
    }

    // Check permission to read inventory
    const permCtx: PermissionContext = {
      userId: ctx.userId!,
      userType: (userWithRoles.userType as 'admin' | 'employee' | 'other') || 'employee',
      departmentId: null,
    };
    const canRead = await checkPermission(permCtx, 'inventory.read');
    if (!canRead) {
      return sendError(ErrorCodes.FORBIDDEN, 'Insufficient permissions to view inventory');
    }

    const { searchParams } = new URL(req.url);
    const page = parseInt(searchParams.get('page') || '1');
    const limit = Math.min(parseInt(searchParams.get('limit') || '100'), 500);  // Default 100, max 500
    const inventoryTypeId = searchParams.get('inventoryTypeId') || undefined;
    const category = searchParams.get('category') || undefined;
    const itemType = searchParams.get('itemType') || undefined;
    const location = searchParams.get('location') || undefined;
    const search = searchParams.get('search') || undefined;
    const lowStock = searchParams.get('lowStock') === 'true';
    const expired = searchParams.get('expired') === 'true';
    const departmentId = searchParams.get('departmentId') || undefined;

    // If no department specified, use restaurant department
    let activeDeptId = departmentId;
    if (!activeDeptId) {
      const restaurantDept = await prisma.department.findFirst({ where: { code: 'restaurant' } });
      if (restaurantDept) {
        activeDeptId = restaurantDept.id;
      }
    }

    let items: any[] = [];

    if (search) {
      // Search across all items regardless of department
      // Search by name, SKU, or description (case-insensitive)
      items = await prisma.inventoryItem.findMany({
        where: {
          isActive: true,
          deletedAt: null,
          OR: [
            { name: { contains: search, mode: 'insensitive' } },
            { sku: { contains: search, mode: 'insensitive' } },
            { description: { contains: search, mode: 'insensitive' } },
          ],
        },
        include: { 
          inventoryType: true,
          usedAsExtras: {
            select: { id: true }
          },
          departmentInventories: true,  // Include all department allocations
        },
        orderBy: { name: 'asc' },
      });
    } else if (lowStock) {
      items = await inventoryItemService.getLowStockItems();
    } else if (expired) {
      items = await inventoryItemService.getExpiredItems();
    } else {
      // Query directly from Prisma to ensure isActive filter and exclude soft-deleted items
      const where: any = { isActive: true, deletedAt: null };
      if (inventoryTypeId) where.inventoryTypeId = inventoryTypeId;
      if (category) where.category = category;
      if (itemType) where.itemType = itemType;
      if (location) where.location = location;

      items = await prisma.inventoryItem.findMany({
        where,
        include: { 
          inventoryType: true,
          usedAsExtras: {
            select: { id: true }
          }
        },
        orderBy: { name: 'asc' },
      });
    }

    // For search/lowStock/expired paths, fetch usedAsExtras separately
    if (items.length > 0 && (search || lowStock || expired)) {
      const itemIds = items.map(i => i.id);
      const itemsWithExtras = await prisma.inventoryItem.findMany({
        where: { id: { in: itemIds } },
        select: { 
          id: true,
          usedAsExtras: {
            select: { id: true }
          }
        }
      });
      
      const extrasMap = new Map(itemsWithExtras.map(i => [i.id, i.usedAsExtras]));
      items = items.map(item => ({
        ...item,
        usedAsExtras: extrasMap.get(item.id) || []
      }));
    }

    // Enrich items with quantities from consolidated inventory (sum across all departments)
    if (items.length > 0) {
      const itemIds = items.map((item: any) => item.id);
      
      // Get total quantities by summing across all departments for each item
      const totals = await prisma.departmentInventory.groupBy({
        by: ['inventoryItemId'],
        where: {
          inventoryItemId: { in: itemIds },
          sectionId: null  // Only department-level, not sections
        },
        _sum: {
          quantity: true
        }
      });
      
      const quantityMap = new Map(totals.map(t => [t.inventoryItemId, t._sum.quantity ?? 0]));
      
      items = items.map((item: any) => ({
        ...item,
        quantity: quantityMap.get(item.id) ?? 0,
      }));
    }

    // Apply pagination
    const total = items.length;
    const startIdx = (page - 1) * limit;
    const endIdx = startIdx + limit;
    const paginatedItems = items.slice(startIdx, endIdx);
    const pages = Math.ceil(total / limit);

    return sendSuccess(
      {
        items: paginatedItems,
        meta: {
          total,
          page,
          limit,
          pages,
          departmentId: activeDeptId,
        },
      },
      'Inventory items fetched successfully'
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to fetch inventory items';
    return sendError(ErrorCodes.INTERNAL_ERROR, message);
  }
}

/**
 * POST /api/inventory
 * Create a new inventory item
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();

    // Validate required fields
    if (!body.name || !body.category || body.unitPrice === undefined) {
      return sendError(
        ErrorCodes.VALIDATION_ERROR,
        'Missing required fields: name, category, unitPrice'
      );
    }

    const initialQuantity = body.quantity === undefined ? 0 : Number(body.quantity);
    if (!Number.isInteger(initialQuantity) || initialQuantity < 0) {
      return sendError(
        ErrorCodes.VALIDATION_ERROR,
        'Initial quantity must be a non-negative whole number'
      );
    }

    let departmentId: string | undefined;
    if (initialQuantity > 0) {
      if (!body.departmentCode) {
        return sendError(
          ErrorCodes.VALIDATION_ERROR,
          'Select a department before creating inventory with an initial quantity'
        );
      }

      const department = await prisma.department.findFirst({
        where: { code: body.departmentCode },
        select: { id: true },
      });
      if (!department) {
        return sendError(ErrorCodes.VALIDATION_ERROR, 'Selected department was not found');
      }
      departmentId = department.id;
    }

    // Auto-generate SKU if not provided (category + timestamp)
    let sku = body.sku;
    if (!sku && body.category) {
      const timestamp = Date.now().toString().slice(-6);
      const prefix = body.category.slice(0, 3).toUpperCase();
      sku = `${prefix}-${timestamp}`;
    }

    if (!sku) {
      return sendError(ErrorCodes.VALIDATION_ERROR, 'SKU could not be generated or provided');
    }

    // Strict category validation: build allowed categories from departments mapping
    try {
      const depts = await prisma.department.findMany({ select: { code: true } });
      const allowed = Array.from(new Set(depts.map((d) => mapDeptCodeToCategory(d.code)).filter(Boolean)));
      if (allowed.length > 0 && !allowed.includes(body.category)) {
        return sendError(ErrorCodes.VALIDATION_ERROR, 'Invalid category. Must be one of: ' + allowed.join(', '));
      }
    } catch (err) {
      console.warn('[Inventory] Could not validate category against departments', err);
    }

    // Check if SKU already exists
    const existing = await prisma.inventoryItem.findUnique({ where: { sku } });
    if (existing) {
      return sendError(ErrorCodes.VALIDATION_ERROR, `Inventory item with SKU "${sku}" already exists`);
    }

    // Get or create default inventory type
    let inventoryTypeId = (await prisma.inventoryType.findFirst({ where: { typeName: 'General' } }))?.id;
    if (!inventoryTypeId) {
      const defaultType = await prisma.inventoryType.create({ data: { typeName: 'General' } });
      inventoryTypeId = defaultType.id;
    }

    const item = await prisma.$transaction(async (tx) => {
      const createdItem = await tx.inventoryItem.create({
        data: {
          name: body.name,
          sku,
          category: body.category,
          unitPrice: Number(body.unitPrice), // Forms send prices in cents
          quantity: initialQuantity,
          description: body.description || null,
          itemType: body.itemType || null,
          inventoryTypeId,
          isActive: true,
        },
      });

      if (departmentId && initialQuantity > 0) {
        await tx.departmentInventory.create({
          data: {
            departmentId,
            inventoryItemId: createdItem.id,
            quantity: initialQuantity,
          },
        });
        await tx.inventoryMovement.create({
          data: {
            inventoryItemId: createdItem.id,
            movementType: 'in',
            quantity: initialQuantity,
            reason: 'Initial stock on inventory creation',
          },
        });
      }

      return createdItem;
    });

    if (!item) {
      return sendError(ErrorCodes.INTERNAL_ERROR, 'Failed to create inventory item');
    }

    return sendSuccess(item, 'Inventory item created successfully', 201);
  } catch (error) {
    console.error('[Inventory POST] Error:', error);
    const message = error instanceof Error ? error.message : 'Failed to create inventory item';
    return sendError(ErrorCodes.INTERNAL_ERROR, message);
  }
}

/**
 * DELETE /api/inventory/:id or ?id=
 * Delete/deactivate an inventory item (admin only)
 */
export async function DELETE(req: NextRequest) {
  try {
    const url = new URL(req.url);
    
    // Check query string first, then pathname
    let id: string | null = url.searchParams.get('id');
    if (!id) {
      const pathId = url.pathname.split('/').pop();
      id = pathId && pathId !== 'route.ts' && pathId !== 'inventory' ? pathId : null;
    }

    if (!id) {
      return sendError(ErrorCodes.VALIDATION_ERROR, 'Inventory item ID is required');
    }

    // Soft delete: set isActive to false
    const item = await prisma.inventoryItem.update({
      where: { id },
      data: { isActive: false },
    });

    if (!item) {
      return sendError(ErrorCodes.NOT_FOUND, 'Inventory item not found');
    }

    return sendSuccess(item, 'Inventory item deleted successfully');
  } catch (error: any) {
    console.error('[Inventory DELETE] Error:', error);
    
    // Handle Prisma not found error
    if (error?.code === 'P2025') {
      return sendError(ErrorCodes.NOT_FOUND, 'Inventory item not found');
    }
    
    const message = error instanceof Error ? error.message : 'Failed to delete inventory item';
    return sendError(ErrorCodes.INTERNAL_ERROR, message);
  }
}

