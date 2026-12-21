import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AllowCommercialRecovery } from './commercial-access.decorator';
import { SaasCommercialService } from './saas-commercial.service';
import { SaasAdminGuard } from './saas-admin.guard';
import { ActivateSubscriptionDto, RenewSubscriptionDto, StartTrialDto, SubscriptionReasonDto } from './dto';
import { ParseOrganizationIdPipe } from './organization-id.pipe';
import { parseCommercialDate } from './commercial-date';

@ApiTags('saas-control-plane')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('saas')
export class SaasController {
  constructor(private readonly commercial: SaasCommercialService) {}

  @Get('cuenta/estado')
  @AllowCommercialRecovery()
  getOwnStatus(@CurrentUser('organizacionId') organizacionId: string) {
    return this.commercial.getOrganizationStatus(organizacionId);
  }
}

@ApiTags('saas-admin')
@ApiBearerAuth()
@UseGuards(SaasAdminGuard)
@Controller('saas/admin')
export class SaasAdminController {
  constructor(private readonly commercial: SaasCommercialService) {}

  @Get('planes')
  listPlans() { return this.commercial.listPlans(); }

  @Get('organizaciones')
  listOrganizations() { return this.commercial.listOrganizations(); }

  @Get('organizaciones/:id')
  getOrganization(@Param('id', ParseOrganizationIdPipe) id: string) { return this.commercial.getOrganizationStatus(id); }

  @Get('organizaciones/:id/auditoria')
  listAudit(@Param('id', ParseOrganizationIdPipe) id: string) { return this.commercial.listAudit(id); }

  @Patch('administradores/:usuarioId/revocacion')
  revokeAdministrator(@Param('usuarioId', ParseUUIDPipe) usuarioId: string) {
    return this.commercial.revokeAdministrator(usuarioId);
  }

  @Post('organizaciones/:id/prueba')
  startTrial(@Param('id', ParseOrganizationIdPipe) id: string, @CurrentUser('id') actorId: string, @Body() dto: StartTrialDto) {
    return this.commercial.startTrial(id, actorId, dto.planId, dto.dias, dto.motivo);
  }

  @Post('organizaciones/:id/activar')
  activate(@Param('id', ParseOrganizationIdPipe) id: string, @CurrentUser('id') actorId: string, @Body() dto: ActivateSubscriptionDto) {
    return this.commercial.activate(id, actorId, dto.planId, parseCommercialDate(dto.finPeriodo), dto.motivo);
  }

  @Post('organizaciones/:id/renovar')
  renew(@Param('id', ParseOrganizationIdPipe) id: string, @CurrentUser('id') actorId: string, @Body() dto: RenewSubscriptionDto) {
    return this.commercial.renew(id, actorId, parseCommercialDate(dto.finPeriodo)!, dto.planId, dto.motivo);
  }

  @Post('organizaciones/:id/suspender')
  suspend(@Param('id', ParseOrganizationIdPipe) id: string, @CurrentUser('id') actorId: string, @Body() dto: SubscriptionReasonDto) {
    return this.commercial.suspend(id, actorId, dto.motivo);
  }

  @Post('organizaciones/:id/cancelar')
  cancel(@Param('id', ParseOrganizationIdPipe) id: string, @CurrentUser('id') actorId: string, @Body() dto: SubscriptionReasonDto) {
    return this.commercial.cancel(id, actorId, dto.motivo);
  }
}

