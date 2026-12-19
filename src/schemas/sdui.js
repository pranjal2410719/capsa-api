import { z } from 'zod';

const hexColor = z.string().regex(/^#[0-9A-Fa-f]{6}$/);

export const sduiActionSchema = z.object({
  type: z.enum(['open_course', 'open_material', 'open_tab', 'filter_category']),
  id: z.string().min(1).max(80),
});

export const sduiWidgetSchema = z.discriminatedUnion('type', [
  z.object({
    id: z.string().min(1).max(64),
    type: z.literal('hero_banner'),
    title: z.string().min(1).max(120),
    subtitle: z.string().max(200).optional(),
    ctaLabel: z.string().min(1).max(40).optional(),
    gradientHex: z.array(hexColor).min(2).max(3).optional(),
    action: sduiActionSchema.optional(),
  }),
  z.object({
    id: z.string().min(1).max(64),
    type: z.literal('announcement_strip'),
    title: z.string().min(1).max(160),
    action: sduiActionSchema.optional(),
  }),
  z.object({
    id: z.string().min(1).max(64),
    type: z.literal('featured_course_ids'),
    title: z.string().min(1).max(80),
    courseIds: z.array(z.string().min(1).max(64)).min(1).max(12),
  }),
]);

export const sduiHomeSchema = z.object({
  schemaVersion: z.literal(1),
  screen: z.literal('home'),
  updatedAt: z.string().datetime().optional(),
  widgets: z.array(sduiWidgetSchema).max(20),
});
