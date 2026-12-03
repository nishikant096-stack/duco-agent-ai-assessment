import {
  ConflictException,
  GoneException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { ErrorCode } from '../common/error-codes';
import { redactPii } from '../common/pii-redactor';
import { PrismaService } from '../prisma/prisma.service';
import { CreateQuoteDto } from './dto/create-quote.dto';
import { MedicalDeclarationDto } from './dto/medical-declaration.dto';
import { evaluateEligibility } from './eligibility';
import { calculatePremium } from './premium.calculator';
import { assertTransition } from './quote-state-machine';
import { QUOTE_VALIDITY_MS, QuoteView, toQuoteView } from './views';

@Injectable()
export class QuoteService {
  constructor(private readonly prisma: PrismaService) {}

  /** Step 1 - calculate the premium and lock it for 15 minutes. */
  async createQuote(dto: CreateQuoteDto): Promise<QuoteView> {
    const premium = calculatePremium(dto);

    // One timestamp drives both columns, so expires_at - created_at is *exactly* 15 minutes.
    const now = new Date();
    const expiresAt = new Date(now.getTime() + QUOTE_VALIDITY_MS);

    const quote = await this.prisma.quote.create({
      data: {
        age: dto.age,
        hasPreExistingConditions: dto.hasPreExistingConditions,
        basePremium: premium.base,
        ageLoading: premium.ageLoading,
        conditionLoading: premium.conditionLoading,
        totalPremium: premium.total,
        createdAt: now,
        expiresAt,
      },
      include: { policy: true },
    });

    return toQuoteView(quote, now);
  }

  async getQuote(id: string): Promise<QuoteView> {
    const quote = await this.prisma.quote.findUnique({ where: { id }, include: { policy: true } });
    if (!quote) {
      throw new NotFoundException({ code: ErrorCode.QuoteNotFound, message: 'Quote not found.' });
    }
    return toQuoteView(quote, new Date());
  }

  /** Step 2 - store the health declaration, evaluate eligibility, advance the state machine. */
  async declareMedical(id: string, dto: MedicalDeclarationDto): Promise<QuoteView> {
    const quote = await this.prisma.quote.findUnique({ where: { id } });
    if (!quote) {
      throw new NotFoundException({ code: ErrorCode.QuoteNotFound, message: 'Quote not found.' });
    }

    assertTransition(quote.status, 'MEDICAL_DECLARED');

    const now = new Date();
    if (quote.expiresAt <= now) {
      throw new GoneException({
        code: ErrorCode.QuoteExpired,
        message: 'This quote has expired. Please recalculate your premium.',
      });
    }

    const eligibility = evaluateEligibility(dto);
    if (!eligibility.eligible) {
      throw new UnprocessableEntityException({
        code: ErrorCode.NotEligible,
        message: `We are unable to offer CareShield Max online. ${eligibility.reasons.join(' ')}`,
        reasons: eligibility.reasons,
      });
    }

    // Compare-and-set: the WHERE clause re-checks status and expiry atomically, so two concurrent
    // declarations (or one racing the expiry) cannot both succeed.
    // PII safety: free text is redacted BEFORE it is persisted; the raw text is never stored or logged.
    const redaction = redactPii(dto.additionalDetails);
    const safeDeclaration: Prisma.InputJsonObject = {
      ...dto,
      additionalDetails: redaction.text,
      additionalDetailsRedactions: redaction.count,
    };

    const result = await this.prisma.quote.updateMany({
      where: { id, status: 'QUOTE_GENERATED', expiresAt: { gt: now } },
      data: {
        status: 'MEDICAL_DECLARED',
        medicalDeclaration: safeDeclaration,
      },
    });
    if (result.count !== 1) {
      throw new ConflictException({
        code: ErrorCode.ConcurrentModification,
        message: 'The quote was modified by another request. Please reload and try again.',
      });
    }

    return this.getQuote(id);
  }
}
