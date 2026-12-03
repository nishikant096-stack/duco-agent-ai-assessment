import { Equals, IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';

export class MedicalDeclarationDto {
  @IsBoolean()
  isSmoker!: boolean;

  @IsBoolean()
  hasHeartCondition!: boolean;

  @IsBoolean()
  hasCancerHistory!: boolean;

  @IsBoolean()
  hospitalisedInLast12Months!: boolean;

  @Equals(true, { message: 'You must confirm that the declaration is accurate and complete' })
  confirmsAccuracy!: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  additionalDetails?: string;
}
