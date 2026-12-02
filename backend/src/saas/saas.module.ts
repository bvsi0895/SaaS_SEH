import { Global, Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { TenancyModule } from '../tenancy/tenancy.module';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { SaasAdminGuard } from './saas-admin.guard';
import { SaasCommercialService } from './saas-commercial.service';
import { SaasAdminController, SaasController } from './saas.controller';
import { NotificationsModule } from '../notifications/notifications.module';
import { SaasExpiryNotificationService } from './saas-expiry-notification.service';

@Global()
@Module({
  imports: [PrismaModule, TenancyModule, NotificationsModule],
  controllers: [SaasController, SaasAdminController],
  providers: [SaasCommercialService, SaasExpiryNotificationService, SaasAdminGuard, JwtAuthGuard],
  exports: [SaasCommercialService, SaasAdminGuard, JwtAuthGuard],
})
export class SaasModule {}


