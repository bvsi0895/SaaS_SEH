import { BadRequestException, Injectable, PipeTransform } from '@nestjs/common';

// Las organizaciones nuevas usan UUID, pero las filas heredadas pueden tener
// identificadores alfanuméricos con guiones o guiones bajos. No se transforman
// ni se normalizan: se valida el valor recibido y se consulta exactamente ese ID.
const ORGANIZATION_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,254}$/;

@Injectable()
export class ParseOrganizationIdPipe implements PipeTransform<string, string> {
  transform(value: string) {
    if (typeof value !== 'string' || !ORGANIZATION_ID_PATTERN.test(value)) {
      throw new BadRequestException('El identificador de organización es inválido');
    }
    return value;
  }
}
