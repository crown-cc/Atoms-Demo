import { tool } from "ai";
import { z } from "zod";
import type { Project } from "@atoms/contracts";
const clarificationInput = z.object({
          question: z.string().min(1).max(800),
          fields: z
            .array(
              z.object({
                multiple: z.boolean().optional(),
                label: z.string().min(1).max(100),
                options: z.array(z.string().min(1).max(80)).max(6),
              }),
            )
            .max(3)
            .optional(),
        });

export function clarificationTool(p:Project, repair=false) {
  return tool({
        inputSchema: clarificationInput,
        execute: async ({ question, fields }) => {
          if (repair) return "请直接修复网页";
          if (!p.candidate) {
            p.question = question;
            p.fields = fields;
          }
          return "等待回答";
        },
      });
}
