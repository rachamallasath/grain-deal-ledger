import { num } from "./format";

export const COMMODITY_UNITS = [
  { value: "kg", label: "Kilogram (kg)", short: "kg", singular: "kg", scale: 1, weight: true },
  { value: "quintal", label: "Quintal (100 kg)", short: "Qtl", singular: "Quintal", scale: 100, weight: true },
  { value: "mt", label: "Metric ton (1,000 kg)", short: "MT", singular: "MT", scale: 1000, weight: true },
  { value: "piece", label: "Pieces", short: "pieces", singular: "piece", scale: 1, weight: false },
  { value: "bag", label: "Bags", short: "bags", singular: "bag", scale: 1, weight: false },
  { value: "litre", label: "Litres", short: "litres", singular: "litre", scale: 1, weight: false },
  { value: "metre", label: "Metres (m)", short: "m", singular: "metre", scale: 1, weight: false },
  { value: "square_metre", label: "Square metres (m²)", short: "m²", singular: "m²", scale: 1, weight: false },
  { value: "cubic_metre", label: "Cubic metres (m³)", short: "m³", singular: "m³", scale: 1, weight: false },
  { value: "centimetre", label: "Centimetres (cm)", short: "cm", singular: "cm", scale: 1, weight: false },
  { value: "millimetre", label: "Millimetres (mm)", short: "mm", singular: "mm", scale: 1, weight: false },
  { value: "kilometre", label: "Kilometres (km)", short: "km", singular: "km", scale: 1, weight: false },
  { value: "foot", label: "Feet (ft)", short: "ft", singular: "foot", scale: 1, weight: false },
  { value: "inch", label: "Inches (in)", short: "in", singular: "inch", scale: 1, weight: false },
  { value: "yard", label: "Yards (yd)", short: "yd", singular: "yard", scale: 1, weight: false },
  { value: "square_foot", label: "Square feet (ft²)", short: "ft²", singular: "ft²", scale: 1, weight: false },
  { value: "square_centimetre", label: "Square centimetres (cm²)", short: "cm²", singular: "cm²", scale: 1, weight: false },
  { value: "square_millimetre", label: "Square millimetres (mm²)", short: "mm²", singular: "mm²", scale: 1, weight: false },
  { value: "square_yard", label: "Square yards (yd²)", short: "yd²", singular: "yd²", scale: 1, weight: false },
  { value: "acre", label: "Acres", short: "acres", singular: "acre", scale: 1, weight: false },
  { value: "hectare", label: "Hectares (ha)", short: "ha", singular: "hectare", scale: 1, weight: false },
  { value: "cubic_foot", label: "Cubic feet (ft³)", short: "ft³", singular: "ft³", scale: 1, weight: false },
  { value: "cubic_centimetre", label: "Cubic centimetres (cm³)", short: "cm³", singular: "cm³", scale: 1, weight: false },
  { value: "cubic_inch", label: "Cubic inches (in³)", short: "in³", singular: "in³", scale: 1, weight: false },
  { value: "millilitre", label: "Millilitres (mL)", short: "mL", singular: "mL", scale: 1, weight: false },
  { value: "kilolitre", label: "Kilolitres (kL)", short: "kL", singular: "kL", scale: 1, weight: false },
  { value: "gallon", label: "Gallons", short: "gallons", singular: "gallon", scale: 1, weight: false },
  { value: "gram", label: "Grams (g)", short: "g", singular: "gram", scale: 1, weight: false },
  { value: "milligram", label: "Milligrams (mg)", short: "mg", singular: "mg", scale: 1, weight: false },
  { value: "pound", label: "Pounds (lb)", short: "lb", singular: "pound", scale: 1, weight: false },
  { value: "ounce", label: "Ounces (oz)", short: "oz", singular: "ounce", scale: 1, weight: false },
  { value: "dozen", label: "Dozens", short: "dozen", singular: "dozen", scale: 1, weight: false },
  { value: "pair", label: "Pairs", short: "pairs", singular: "pair", scale: 1, weight: false },
  { value: "box", label: "Boxes", short: "boxes", singular: "box", scale: 1, weight: false },
  { value: "carton", label: "Cartons", short: "cartons", singular: "carton", scale: 1, weight: false },
  { value: "packet", label: "Packets", short: "packets", singular: "packet", scale: 1, weight: false },
  { value: "bundle", label: "Bundles", short: "bundles", singular: "bundle", scale: 1, weight: false },
  { value: "roll", label: "Rolls", short: "rolls", singular: "roll", scale: 1, weight: false },
  { value: "bale", label: "Bales", short: "bales", singular: "bale", scale: 1, weight: false },
  { value: "drum", label: "Drums", short: "drums", singular: "drum", scale: 1, weight: false },
  { value: "pallet", label: "Pallets", short: "pallets", singular: "pallet", scale: 1, weight: false },
  { value: "sheet", label: "Sheets", short: "sheets", singular: "sheet", scale: 1, weight: false },
  { value: "set", label: "Sets", short: "sets", singular: "set", scale: 1, weight: false },
  { value: "hour", label: "Hours", short: "hours", singular: "hour", scale: 1, weight: false },
  { value: "day", label: "Days", short: "days", singular: "day", scale: 1, weight: false },
] as const;
export type MeasurementUnit = (typeof COMMODITY_UNITS)[number]["value"];
export function unitInfo(unit: string | null | undefined) {
  if (!unit?.trim()) return COMMODITY_UNITS[1];
  return COMMODITY_UNITS.find((u) => u.value === unit) ?? { value: unit, label: unit, short: unit, singular: unit, scale: 1, weight: false };
}
export function isWeightUnit(unit: string | null | undefined) { return unitInfo(unit).weight; }
export function toStoredQuantity(value: number, unit: string) { return value * unitInfo(unit).scale; }
export function fromStoredQuantity(value: number, unit: string) { return value / unitInfo(unit).scale; }
export function quantityLabel(value: number | null | undefined, unit: string | null | undefined) { return `${num(value)} ${unitInfo(unit).short}`; }

/** Suggestions only: arbitrary custom parameter units remain valid. */
export const PARAMETER_UNITS = ["%", "mm", "cm", "m", "metre", "m²", "square metre", "m³", "cubic metre", "mm²", "cm²", "mm³", "cm³", "km", "ft", "ft²", "ft³", "in", "in²", "in³", "yd", "yd²", "yd³", "acre", "hectare", "µm", "nm", "kg", "g", "mg", "µg", "MT", "Quintal", "lb", "oz", "ppm", "ppb", "ppt", "mg/kg", "g/kg", "mg/L", "g/L", "kg/m³", "g/cm³", "kg/hl", "L", "mL", "kL", "gallon", "°C", "°F", "K", "pH", "°Brix", "cP", "cSt", "Pa", "kPa", "MPa", "bar", "psi", "N", "kN", "J", "kJ/kg", "kcal/kg", "W", "kW", "kWh", "V", "A", "Hz", "m/s", "km/h", "count", "pieces", "bags", "dozen", "pairs", "boxes", "rolls", "seconds", "minutes", "hours", "days"];