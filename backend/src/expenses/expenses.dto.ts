import { IsIn, IsNumber, IsOptional, IsString, MaxLength, Min } from 'class-validator';

export const EXPENSE_CATEGORIES = [
  'Supplies',
  'Rent',
  'Salaries',
  'Maintenance',
  'Utilities',
  'Other',
] as const;

export class CreateExpenseDto {
  @IsIn(EXPENSE_CATEGORIES)
  category: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  description?: string;

  @IsNumber()
  @Min(0.01)
  amount: number;

  @IsOptional()
  @IsString()
  expenseDate?: string; // ISO date; defaults to today
}