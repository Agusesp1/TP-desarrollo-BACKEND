jest.mock('../../src/models/quota.model', () => ({}));
jest.mock('../../src/models/priceCuota.model', () => ({}));
jest.mock('../../src/models/user.model', () => ({}));

const {
  aFechaStr,
  sumarMeses,
  sumarDias,
  formatearPeriodo,
  calcularEstadoReal
} = require('../../src/services/quota.service');

describe('quota.service - Lógica de fechas y estados de cuotas', () => {
  describe('aFechaStr', () => {
    test('debe convertir una fecha en formato DD/MM/YYYY a YYYY-MM-DD', () => {
      expect(aFechaStr('5/3/2026')).toBe('2026-03-05');
      expect(aFechaStr('25/12/2026')).toBe('2026-12-25');
    });

    test('debe recortar un string ISO a YYYY-MM-DD', () => {
      expect(aFechaStr('2026-10-15T14:30:00.000Z')).toBe('2026-10-15');
    });

    test('debe formatear un objeto Date a YYYY-MM-DD', () => {
      const fecha = new Date(2026, 6, 9); // 9 de julio de 2026
      expect(aFechaStr(fecha)).toBe('2026-07-09');
    });
  });

  describe('sumarMeses', () => {
    test('debe sumar meses normalmente y cambiar de año cuando corresponde', () => {
      expect(sumarMeses('2026-03-15', 2)).toBe('2026-05-15');
      expect(sumarMeses('2026-11-10', 3)).toBe('2027-02-10');
    });

    test('debe manejar el desborde de fin de mes correctamente (ej. 31 de enero + 1 mes)', () => {
      expect(sumarMeses('2026-01-31', 1)).toBe('2026-02-28');
      expect(sumarMeses('2024-01-31', 1)).toBe('2024-02-29'); // año bisiesto
    });
  });

  describe('sumarDias', () => {
    test('debe sumar días cruzando el cambio de mes correctamente', () => {
      expect(sumarDias('2026-03-30', 5)).toBe('2026-04-04');
      expect(sumarDias('2026-12-29', 5)).toBe('2027-01-03');
    });
  });

  describe('formatearPeriodo', () => {
    test('debe devolver el nombre del mes en español junto al año', () => {
      expect(formatearPeriodo('2026-01-01')).toBe('Enero 2026');
      expect(formatearPeriodo('2026-10-20')).toBe('Octubre 2026');
      expect(formatearPeriodo('2026-12-31')).toBe('Diciembre 2026');
    });
  });

  describe('calcularEstadoReal', () => {
    const cuotaBase = {
      date_vencimiento: '2026-05-10',
      date_limite_payment: '2026-05-15',
      status: 'pendiente',
      date_payment: null
    };

    test('debe retornar "pagado" si ya tiene fecha de pago o estado pagado', () => {
      expect(
        calcularEstadoReal({ ...cuotaBase, date_payment: '2026-05-08' }, '2026-05-20')
      ).toBe('pagado');

      expect(
        calcularEstadoReal({ ...cuotaBase, status: 'pagado' }, '2026-05-20')
      ).toBe('pagado');
    });

    test('debe retornar "pendiente" cuando la fecha de referencia es menor o igual al vencimiento', () => {
      expect(calcularEstadoReal(cuotaBase, '2026-05-01')).toBe('pendiente');
      expect(calcularEstadoReal(cuotaBase, '2026-05-10')).toBe('pendiente');
    });

    test('debe retornar "en demora" durante los 5 días de gracia posteriores al vencimiento', () => {
      expect(calcularEstadoReal(cuotaBase, '2026-05-11')).toBe('en demora');
      expect(calcularEstadoReal(cuotaBase, '2026-05-15')).toBe('en demora');
    });

    test('debe retornar "no pagado" cuando se supera la fecha límite de pago', () => {
      expect(calcularEstadoReal(cuotaBase, '2026-05-16')).toBe('no pagado');
    });
  });
});
