// lib/prisma.ts
import { PrismaClient } from "@prisma/client";
import { createPrismaClient } from "./prisma-client";

class PrismaSingleton {
  private static instance: PrismaClient;

  private constructor() {}

  public static getInstance(): PrismaClient {
    if (!PrismaSingleton.instance) {
      PrismaSingleton.instance = createPrismaClient();
    }
    return PrismaSingleton.instance;
  }
}

const prisma = PrismaSingleton.getInstance();

export default prisma;
