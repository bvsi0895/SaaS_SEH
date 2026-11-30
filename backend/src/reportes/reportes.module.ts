import { Module } from '@nestjs/common';
import { ReportesController } from './reportes.controller';
import { ReportesService } from './reportes.service';
import { PrismaModule } from '../prisma/prisma.module';
import { HallazgosModule } from '../hallazgos/hallazgos.module';
import { SaasModule } from '../saas/saas.module';

@Module({
  imports: [PrismaModule, HallazgosModule, SaasModule],
  controllers: [ReportesController],
  providers: [ReportesService],
  exports: [ReportesService],
})
export class ReportesModule {}

