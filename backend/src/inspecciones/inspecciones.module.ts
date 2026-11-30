import { Module } from '@nestjs/common';
import { InspeccionesController } from './inspecciones.controller';
import { InspeccionesService } from './inspecciones.service';
import { PrismaModule } from '../prisma/prisma.module';
import { SaasModule } from '../saas/saas.module';

@Module({
  imports: [PrismaModule, SaasModule],
  controllers: [InspeccionesController],
  providers: [InspeccionesService],
  exports: [InspeccionesService],
})
export class InspeccionesModule {}

