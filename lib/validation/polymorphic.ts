import { z } from "zod";
import { POLY_ENTITY_TYPES, TAG_ENTITY_TYPES } from "@/lib/db/schema";

export const EntityTypeSchema = z.enum(POLY_ENTITY_TYPES as unknown as [typeof POLY_ENTITY_TYPES[number], ...typeof POLY_ENTITY_TYPES[number][]]);
export const TagEntityTypeSchema = z.enum(TAG_ENTITY_TYPES as unknown as [typeof TAG_ENTITY_TYPES[number], ...typeof TAG_ENTITY_TYPES[number][]]);
