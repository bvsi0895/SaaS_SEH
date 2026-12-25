export class OperationalAccessError extends Error {
  constructor(message = 'La aplicación móvil requiere un acceso operativo autorizado') {
    super(message);
    this.name = 'OperationalAccessError';
  }
}
