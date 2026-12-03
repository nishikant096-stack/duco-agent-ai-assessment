import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { CheckoutService } from './checkout.service';
import { CheckoutDto } from './dto/checkout.dto';
import { CreateQuoteDto } from './dto/create-quote.dto';
import { MedicalDeclarationDto } from './dto/medical-declaration.dto';
import { QuoteService } from './quote.service';

/** Mounted under the global prefix, i.e. /api/v1/insurance/... */
@Controller('insurance')
export class InsuranceController {
  constructor(
    private readonly quotes: QuoteService,
    private readonly checkoutService: CheckoutService,
  ) {}

  /** Step 1: calculate + lock premium. */
  @Post('quote')
  @HttpCode(HttpStatus.CREATED)
  createQuote(@Body() dto: CreateQuoteDto) {
    return this.quotes.createQuote(dto);
  }

  @Get('quote/:id')
  getQuote(@Param('id', ParseUUIDPipe) id: string) {
    return this.quotes.getQuote(id);
  }

  /** Step 2: structured health disclosure + eligibility. */
  @Post('quote/:id/medical-declaration')
  @HttpCode(HttpStatus.OK)
  declareMedical(@Param('id', ParseUUIDPipe) id: string, @Body() dto: MedicalDeclarationDto) {
    return this.quotes.declareMedical(id, dto);
  }

  /** Step 3: pay, bind and issue. Requires an Idempotency-Key header. */
  @Post('checkout')
  async checkout(
    @Body() dto: CheckoutDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const outcome = await this.checkoutService.checkout(dto, idempotencyKey);

    // A replay returns the original status + body (201, or the original stored 4xx) unchanged.
    res.status(outcome.status);
    if (outcome.replayed) {
      res.setHeader('Idempotent-Replayed', 'true');
    }
    return outcome.body;
  }
}
