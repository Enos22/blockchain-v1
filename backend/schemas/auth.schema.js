import { z } from "zod";

const kenyanPhoneSchema = z
  .string()
  .trim()
  .transform((val) => {
    // Rmve spaces, dashes, or parentheses
    let cleaned = val.replace(/[\s\-()]/g, "");

    // Convert +2547... -> 2547...
    if (cleaned.startsWith("+254")) {
      cleaned = cleaned.slice(1);
    }
    // Convert 07... or 01... -> 2547... or 2541...
    else if (cleaned.startsWith("0")) {
      cleaned = "254" + cleaned.slice(1);
    }
    // Convert 7... or 1... (9 digits) -> 2547... or 2541...
    else if (/^[71]\d{8}$/.test(cleaned)) {
      cleaned = "254" + cleaned;
    }

    return cleaned;
  })
  .pipe(
    z
      .string()
      .regex(
        /^254[71]\d{8}$/,
        "Enter a valid Kenyan phone number (e.g., 0712345678 or 254712345678)"
      )
  );

export const loginSchema = z.object({
  phone: kenyanPhoneSchema,
  name: z
    .string()
    .trim()
    .min(2, "Name must be at least 2 characters")
    .max(30, "Name cannot exceed 30 characters"),
});

export const refreshSchema = z.object({
  refresh: z.string().min(10, "Invalid refresh token"),
});
