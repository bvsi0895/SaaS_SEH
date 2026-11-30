import { Module } from '@nestjs/common';
import { AccionesCorrectivasController } from './acciones-correctivas.controller';
import { AccionesCorrectivasService } from './acciones-correctivas.service';
import { PrismaModule } from '../prisma/prisma.module';
import { HallazgosModule } from '../hallazgos/hallazgos.module';
import { SaasModule } from '../saas/saas.module';

@Module({
  imports: [PrismaModule, HallazgosModule, SaasModule],
  controllers: [AccionesCorrectivasController],
  providers: [AccionesCorrectivasService],
  exports: [AccionesCorrectivasService],
})
export class AccionesCorrectivasModule {}

