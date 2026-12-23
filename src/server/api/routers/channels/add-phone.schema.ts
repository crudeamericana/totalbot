import { z } from "zod";

export const addPhoneInput = z.object({
  phone: z
    .string()
    .trim()
    .regex(
      /^\+[1-9]\d{6,14}$/,
      "Enter the number with its country code, like +14155550123.",
    ),
});

export const addPhoneOutput = z.object({ botNumber: z.string() });
