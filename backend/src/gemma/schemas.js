import { z } from 'zod'

const text = z.string().min(1)
const list = z.array(text)
const field = z.strictObject({
  raw: text.nullable(), side: z.enum(['front', 'back', 'side']).nullable(),
  status: z.enum(['visible', 'absent', 'uncertain', 'unreadable', 'conflicting']),
})
const nutrient = z.strictObject({
  raw: text, nutrient: text, amount: text.nullable(), unit: text.nullable(), basis: text.nullable(),
})
export const extractionSchema = z.strictObject({
  product: field, brand: field, manufacturer: field, ingredientText: field,
  ingredients: list, additives: z.array(z.strictObject({ raw: text, name: text.nullable(), code: text.nullable() })),
  nutritionText: field, nutrition: z.array(nutrient), allergens: field, crossContact: field,
  dietarySymbols: field, declarations: field, warnings: field, barcode: field, review: list,
})

export const indicators = ['Red', 'Orange', 'Green', 'Insufficient information']
export const intelligenceSchema = z.strictObject({
  ingredients: z.array(z.strictObject({
    id: text, identity: text, explanation: text, nature: text, usualSources: list, purpose: text,
    dietaryClassification: text, indicator: z.enum(indicators), context: text,
    uncertainty: list, references: list,
  })),
})

export const priority = ['Avoid', 'Limit', "Can't tell", 'No concern found']
const verdict = z.enum(priority)
export const personalSchema = z.strictObject({
  profiles: z.array(z.strictObject({
    id: text, verdict, uncertainty: list,
    reasons: z.array(z.strictObject({
      attribute: text, explanation: text, level: verdict, labelRefs: list, limitations: list,
    })).min(1),
  })),
})

// Only these properties cross the model boundary. No account or family identifiers.
const term = z.string().trim().min(1).max(100).refine(s => !s.includes('@'))
const terms = z.array(term).max(30)
export const demoProfile = z.object({
  fictional: z.literal(true), age: z.number().int().min(0).max(125),
  dietaryPreference: term, conditions: terms, allergies: terms, intolerances: terms,
})
