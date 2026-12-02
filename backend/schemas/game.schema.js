import { z } from 'zod';

const stageEnum = z.enum(['easy', 'medium', 'hard', 'pro'], {
  errorMap: () => ({ message: 'Stage must be easy, medium, hard, or pro.' }),
});

export const kenyanPhoneSchema = z
  .string({ required_error: 'Phone number is required.' })
  .transform((val) => val.replace(/[\s\-()+]/g, ''))
  .transform((val) => {
    if (/^0[71]\d{8}$/.test(val)) return `254${val.slice(1)}`;
    if (/^[71]\d{8}$/.test(val)) return `254${val}`;
    return val;
  })
  .refine((val) => /^254[71]\d{8}$/.test(val), {
    message: 'Enter a valid phone number (e.g., 0712345678 or +254712345678).',
  });

const validateGameStats = (data, ctx) => {
  const maxPossibleScore = data.lines * 300;
  if (data.score > maxPossibleScore) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['score'],
      message: 'Score is impossibly high for the number of lines cleared.',
    });
  }

  const expectedMaxLevel = Math.floor(data.lines / 10) + 1;
  if (data.level > expectedMaxLevel) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['level'],
      message: 'Level does not match line progression.',
    });
  }
};

export const finishSchema = z
  .object({
    phone: kenyanPhoneSchema,
    name: z
      .string({ required_error: 'Player name is required.' })
      .trim()
      .min(2, 'Name must be at least 2 characters long.')
      .max(30, 'Name cannot exceed 30 characters.')
      .regex(/^[a-zA-Z0-9 _-]+$/, 'Name contains invalid characters.'),
    stage: stageEnum,
    score: z
      .number()
      .int('Score must be a whole number.')
      .min(0, 'Score cannot be negative.')
      .max(100000, 'Score exceeds maximum allowed limit.'),
    level: z
      .number()
      .int('Level must be a whole number.')
      .min(1, 'Level must be at least 1.')
      .max(100, 'Level cannot exceed 100.'),
    lines: z
      .number()
      .int('Lines must be a whole number.')
      .min(0, 'Lines cannot be negative.')
      .max(1000, 'Lines cannot exceed 1000.'),
  })
  .superRefine(validateGameStats);

export const saveSchema = z
  .object({
    playerId: z.string().min(1, 'Player ID is required.'),
    score: z.number().int().min(0).max(100000),
    level: z.number().int().min(1).max(100),
    lines: z.number().int().min(0).max(1000),
    board: z
      .array(
        z
          .array(z.number().int().min(0).max(7))
          .length(10, 'Each board row must have exactly 10 columns.')
      )
      .length(20, 'Board must have exactly 20 rows.'),
    timeLeft: z
      .number()
      .int()
      .min(0, 'Time left cannot be negative.')
      .max(180, 'Time left cannot exceed 180 seconds.'),
    stage: stageEnum,
    mode: z.enum(['timed', 'classic'], {
      errorMap: () => ({ message: 'Invalid game mode.' }),
    }),
  })
  .superRefine((data, ctx) => {
    validateGameStats(data, ctx);

    if (data.mode === 'timed' && data.timeLeft === 180 && data.score > 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['score'],
        message: 'Cannot have a score before the timer starts.',
      });
    }
  });
