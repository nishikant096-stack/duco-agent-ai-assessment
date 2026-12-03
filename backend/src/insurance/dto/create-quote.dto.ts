import { IsBoolean, IsInt, Max, Min } from 'class-validator';

export class CreateQuoteDto {
  @IsInt({ message: 'age must be a whole number' })
  @Min(18, { message: 'age must be at least 18' })
  @Max(99, { message: 'age must be at most 99' })
  age!: number;

  // Strict boolean: "true" / 1 / "yes" are rejected rather than silently coerced.
  @IsBoolean({ message: 'hasPreExistingConditions must be a boolean' })
  hasPreExistingConditions!: boolean;
}
