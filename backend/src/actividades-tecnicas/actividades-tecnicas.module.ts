import { Module } from "@nestjs/common";
import { PrismaModule } from "../prisma/prisma.module";
import { ActividadesTecnicasController } from "./actividades-tecnicas.controller";
import { ActividadesTecnicasService } from "./actividades-tecnicas.service";

@Module({
  imports: [PrismaModule],
  controllers: [ActividadesTecnicasController],
  providers: [ActividadesTecnicasService],
  exports: [ActividadesTecnicasService],
})
export class ActividadesTecnicasModule {}

