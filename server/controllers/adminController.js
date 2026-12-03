import { getModel, models } from '../models/index.js';

export const getDashboardSummary = (req, res) => {
  const count = (table) => getModel(table).findAll(req.user, { limit: 100000 }).length;
  res.json({
    success: true,
    data: {
      patients: count('profiles'),
      medicineOrders: count('orders'),
      labBookings: count('test_bookings'),
      doctorAppointments: count('doctor_appointments'),
      physiotherapyBookings: count('physiotherapy_bookings'),
      surgeryBookings: count('surgery_bookings'),
      wellnessBookings: count('wellness_bookings'),
      payments: count('payments'),
      inventoryItems: count('medicines'),
    },
  });
};

export const getAdminSidebarCounts = (req, res) => {
  const count = (table) => Number(getModel(table).query({ operation: 'select', limit: 0 }, req.user).count || 0);
  const doctorAppointments = count('doctor_appointments');
  const physiotherapyBookings = count('physiotherapy_bookings');
  const surgeryBookings = count('surgery_bookings');
  const labBookings = count('test_bookings');
  const wellnessBookings = count('wellness_bookings');

  res.json({
    success: true,
    data: {
      users: count('profiles'),
      medicines: count('medicines'),
      labTests: count('diagnostic_tests'),
      surgeryPackages: count('health_packages'),
      wellnessPackages: count('wellness_packages'),
      physiotherapyServices: count('physiotherapy_services'),
      doctors: count('doctors'),
      bookings: doctorAppointments + physiotherapyBookings + surgeryBookings + labBookings + wellnessBookings,
      orders: count('orders'),
      paymentsAndRefunds: count('payments'),
      labExecutives: count('lab_executives'),
      reports: count('reports'),
      prescriptions: count('prescriptions'),
      supportComplaints: count('inquiries'),
    },
  });
};

export const getAdminBookings = (req, res) => {
  const tables = ['orders', 'test_bookings', 'doctor_appointments', 'physiotherapy_bookings', 'surgery_bookings', 'wellness_bookings'];
  const bookings = tables.flatMap((table) => models[table].findAll(req.user, { orders: [{ column: 'created_at', ascending: false }] }).map((row) => ({ ...row, source_table: table })));
  bookings.sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
  res.json({ success: true, count: bookings.length, data: bookings });
};
