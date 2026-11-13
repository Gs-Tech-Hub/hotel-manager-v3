import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { Prisma, PrismaClient } from "@prisma/client";

export function createPrismaClient(
	options: Omit<Prisma.PrismaClientOptions, "adapter"> = {},
): PrismaClient {
	const connectionString = process.env.DATABASE_URL;
	if (!connectionString) {
		throw new Error("DATABASE_URL must be set to create a Prisma client.");
	}

	return new PrismaClient({
		...options,
		adapter: new PrismaPg({ connectionString }),
	});
}
