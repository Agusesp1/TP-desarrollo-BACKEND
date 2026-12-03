const { Op } = require('sequelize');
const Reservation = require('../models/reservation.model');
const Shift = require('../models/shift.model');
const Activity = require('../models/activity.model');
const Teacher = require('../models/teacher.model');
const Branch = require('../models/branch.model');
const User = require('../models/user.model');

// Helper para validar si un turno aplica a un día de la semana específico
const shiftAplicaEnDia = (daySemanaStr, dateStr) => {
  if (!daySemanaStr) return true;
  const [year, month, day] = dateStr.split('-').map(Number);
  const dateObj = new Date(year, month - 1, day);
  const dayIndex = dateObj.getDay(); // 0 = Domingo, 1 = Lunes, ..., 6 = Sábado

  const str = daySemanaStr.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

  if (str.includes('todos')) return true;
  if (str.includes('lunes a sabado')) return dayIndex >= 1 && dayIndex <= 6;
  if (str.includes('lunes a viernes')) return dayIndex >= 1 && dayIndex <= 5;
  if (str.includes('lunes, miercoles y viernes') || (str.includes('lunes') && str.includes('miercoles') && str.includes('viernes'))) {
    return dayIndex === 1 || dayIndex === 3 || dayIndex === 5;
  }
  if (str.includes('martes y jueves') || (str.includes('martes') && str.includes('jueves'))) {
    return dayIndex === 2 || dayIndex === 4;
  }

  const diasMap = {
    domingo: 0,
    domingos: 0,
    lunes: 1,
    martes: 2,
    miercoles: 3,
    jueves: 4,
    viernes: 5,
    sabado: 6,
    sabados: 6
  };

  for (const [name, idx] of Object.entries(diasMap)) {
    if (str.includes(name) && dayIndex === idx) {
      return true;
    }
  }

  return false;
};

// Obtener fecha local en formato YYYY-MM-DD (con offset opcional en días)
const getFechaHoyLocal = (offsetDias = 0) => {
  const d = new Date();
  if (offsetDias) {
    d.setDate(d.getDate() + offsetDias);
  }
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const esFechaISOVálida = (dateStr) => /^\d{4}-\d{2}-\d{2}$/.test(dateStr || '');

// Validar y verificar todas las condiciones previas para reservar un turno
const validateCrearReserva = async (req, res, next) => {
  try {
    const { user_id, shift_id, date } = req.body;

    if (!user_id || !shift_id || !date) {
      return res.status(400).json({
        success: false,
        message: 'El socio, el turno y la fecha son obligatorios'
      });
    }

    const dateHoy = getFechaHoyLocal();

    // Regla de negocio: Solo turnos del mismo día
    if (date !== dateHoy) {
      return res.status(400).json({
        success: false,
        message: 'Solo se permite reservar turnos para el día de hoy.'
      });
    }

    // 1. Verificar socio en BD
    const user = await User.findByPk(user_id);
    if (!user || !user.status) {
      return res.status(404).json({
        success: false,
        message: 'Usuario no encontrado o inactivo.'
      });
    }

    // 2. Verificar turno y actividad en BD
    const shift = await Shift.findByPk(shift_id, {
      include: [
        { model: Activity, as: 'activity' },
        { model: Teacher, as: 'teacher' },
        { model: Branch, as: 'branch' }
      ]
    });

    if (!shift || !shift.status) {
      return res.status(404).json({
        success: false,
        message: 'El turno seleccionado no existe o no se encuentra activo.'
      });
    }

    // 3. Verificar si el turno aplica al día de hoy
    if (!shiftAplicaEnDia(shift.dayOfWeek, date)) {
      return res.status(400).json({
        success: false,
        message: `Este turno (${shift.dayOfWeek}) no se dicta en el día de hoy.`
      });
    }

    // 4. Verificar si el usuario ya reservó este turno para hoy
    const reservationExistente = await Reservation.findOne({
      where: {
        user_id,
        shift_id,
        date,
        status: 'confirmada'
      }
    });

    if (reservationExistente) {
      return res.status(400).json({
        success: false,
        message: 'Ya posees una reserva confirmada para este turno en el día de hoy.'
      });
    }

    // 5. Verificar capacidad disponible real
    const capacityMaximo = shift.activity?.capacity || 20;
    const reservationsActuales = await Reservation.count({
      where: {
        shift_id,
        date,
        status: 'confirmada'
      }
    });

    if (reservationsActuales >= capacityMaximo) {
      return res.status(400).json({
        success: false,
        message: `No hay cupos disponibles. La capacidad máxima de ${capacityMaximo} personas está completa.`
      });
    }

    req.targetUser = user;
    req.shift = shift;
    req.cuposRestantes = capacityMaximo - (reservationsActuales + 1);

    next();
  } catch (error) {
    next(error);
  }
};

// Validar y verificar cancelación de reserva
const validateCancelarReserva = async (req, res, next) => {
  const { id } = req.params;
  const user_id = req.body?.user_id || req.query?.user_id;

  if (!id || isNaN(id) || parseInt(id, 10) <= 0) {
    return res.status(400).json({
      success: false,
      message: 'El identificador de la reserva no es válido'
    });
  }

  try {
    const reservation = await Reservation.findByPk(id, {
      include: [
        {
          model: Shift,
          as: 'shift',
          include: [{ model: Activity, as: 'activity' }]
        }
      ]
    });

    if (!reservation) {
      return res.status(404).json({
        success: false,
        message: 'Reserva no encontrada'
      });
    }

    // Validar autorización del usuario sobre la reserva
    if (user_id && reservation.user_id.toString() !== user_id.toString()) {
      return res.status(403).json({
        success: false,
        message: 'No tienes permiso para cancelar esta reserva'
      });
    }

    req.reservation = reservation;
    next();
  } catch (error) {
    next(error);
  }
};

// Validar y verificar modificación de reserva (otro horario u otro día válido)
const validateActualizarReserva = async (req, res, next) => {
  const { id } = req.params;
  const { user_id, shift_id, date } = req.body;

  if (!id || isNaN(id) || parseInt(id, 10) <= 0) {
    return res.status(400).json({
      success: false,
      message: 'El identificador de la reserva no es válido'
    });
  }

  if (!shift_id || !date) {
    return res.status(400).json({
      success: false,
      message: 'Debes indicar el nuevo turno y la nueva fecha para modificar la reserva.'
    });
  }

  if (!esFechaISOVálida(date)) {
    return res.status(400).json({
      success: false,
      message: 'El formato de la fecha no es válido (se espera YYYY-MM-DD).'
    });
  }

  const dateHoy = getFechaHoyLocal(0);
  const dateMaxima = getFechaHoyLocal(7);

  if (date < dateHoy) {
    return res.status(400).json({
      success: false,
      message: 'No puedes reprogramar una reserva a una fecha pasada.'
    });
  }

  if (date > dateMaxima) {
    return res.status(400).json({
      success: false,
      message: 'Solo puedes reprogramar tu reserva dentro de los próximos 7 días.'
    });
  }

  try {
    // 1. Verificar reserva existente
    const reservation = await Reservation.findByPk(id, {
      include: [
        {
          model: Shift,
          as: 'shift',
          include: [
            { model: Activity, as: 'activity' },
            { model: Teacher, as: 'teacher' },
            { model: Branch, as: 'branch' }
          ]
        }
      ]
    });

    if (!reservation || reservation.status !== 'confirmada') {
      return res.status(404).json({
        success: false,
        message: 'Reserva confirmada no encontrada.'
      });
    }

    // 2. Validar autorización del usuario
    if (user_id && reservation.user_id.toString() !== user_id.toString()) {
      return res.status(403).json({
        success: false,
        message: 'No tienes permiso para modificar esta reserva.'
      });
    }

    // 3. Evitar modificar al mismo turno y misma fecha
    if (
      reservation.shift_id.toString() === shift_id.toString() &&
      reservation.date === date
    ) {
      return res.status(400).json({
        success: false,
        message: 'Debes seleccionar un horario o día diferente al de tu reserva actual.'
      });
    }

    // 4. Verificar nuevo turno en BD
    const nuevoShift = await Shift.findByPk(shift_id, {
      include: [
        { model: Activity, as: 'activity' },
        { model: Teacher, as: 'teacher' },
        { model: Branch, as: 'branch' }
      ]
    });

    if (!nuevoShift || !nuevoShift.status) {
      return res.status(404).json({
        success: false,
        message: 'El nuevo turno seleccionado no existe o no se encuentra activo.'
      });
    }

    // 5. Verificar que el nuevo turno se dicte en el día seleccionado
    if (!shiftAplicaEnDia(nuevoShift.dayOfWeek, date)) {
      return res.status(400).json({
        success: false,
        message: `Este turno (${nuevoShift.dayOfWeek}) no se dicta en la fecha seleccionada.`
      });
    }

    // 6. Verificar que el usuario no tenga ya otra reserva confirmada para ese nuevo turno y fecha
    const reservaDuplicada = await Reservation.findOne({
      where: {
        id: { [Op.ne]: reservation.id },
        user_id: reservation.user_id,
        shift_id: nuevoShift.id,
        date,
        status: 'confirmada'
      }
    });

    if (reservaDuplicada) {
      return res.status(400).json({
        success: false,
        message: 'Ya posees una reserva confirmada para ese horario en la fecha seleccionada.'
      });
    }

    // 7. Verificar capacidad disponible en el nuevo turno y fecha
    const capacityMaximo = nuevoShift.activity?.capacity || 20;
    const reservationsActuales = await Reservation.count({
      where: {
        id: { [Op.ne]: reservation.id },
        shift_id: nuevoShift.id,
        date,
        status: 'confirmada'
      }
    });

    if (reservationsActuales >= capacityMaximo) {
      return res.status(400).json({
        success: false,
        message: `No hay cupos disponibles para el horario elegido. La capacidad máxima de ${capacityMaximo} personas está completa.`
      });
    }

    req.reservation = reservation;
    req.nuevoShift = nuevoShift;
    req.nuevaFecha = date;
    req.cuposRestantes = capacityMaximo - (reservationsActuales + 1);

    next();
  } catch (error) {
    next(error);
  }
};

module.exports = {
  validateCrearReserva,
  validateActualizarReserva,
  validateCancelarReserva,
  shiftAplicaEnDia,
  getFechaHoyLocal
};
