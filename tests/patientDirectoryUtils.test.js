import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatPatientCity,
  formatPatientPhone,
  doesRecordBelongToPatient,
  enrichPatientDirectoryCounts,
  buildUnifiedServiceBookings,
  filterMedicineOrdersOnly,
  getPatientActivityDetails,
  resolveRegisteredCustomerName
} from '../src/utils/patientDirectoryUtils.js';

test('formatPatientCity prevents duplicate Assam suffix and defaults cleanly', () => {
  assert.equal(formatPatientCity('Guwahati, Assam'), 'Guwahati, Assam');
  assert.equal(formatPatientCity('Guwahati, Assam, Assam'), 'Guwahati, Assam');
  assert.equal(formatPatientCity('Guwahati'), 'Guwahati, Assam');
  assert.equal(formatPatientCity('Dispur, assam'), 'Dispur, assam');
  assert.equal(formatPatientCity(''), 'Guwahati, Assam');
});

test('formatPatientPhone normalizes Indian 10-digit phones on a single line', () => {
  assert.equal(formatPatientPhone('9527272727'), '+91 9527272727');
  assert.equal(formatPatientPhone('+91 9645789456'), '+91 9645789456');
  assert.equal(formatPatientPhone('+919527272727'), '+91 9527272727');
  assert.equal(formatPatientPhone(''), '');
});

test('doesRecordBelongToPatient matches by profile_id and normalized phone accurately', () => {
  const watson = {
    rawId: 'PAT-74ea5248-334c-412d-80a4-80508ec908e1',
    id: 'PAT-74ea5248-334c-412d-80a4-80508ec908e1',
    name: 'Watson',
    phone: '+91 9527272727'
  };

  assert.equal(
    doesRecordBelongToPatient(watson, { profile_id: 'PAT-74ea5248-334c-412d-80a4-80508ec908e1', phone: '' }),
    true
  );
  assert.equal(
    doesRecordBelongToPatient(watson, { phone: '9527272727', patientName: 'Watson' }),
    true
  );
  assert.equal(
    doesRecordBelongToPatient(watson, { customer_phone: '+91 9645789456', patientName: 'Honey Singh' }),
    false
  );
});

test('buildUnifiedServiceBookings aggregates all 5 service categories and excludes medicine orders', () => {
  const unified = buildUnifiedServiceBookings({
    labBookings: [{ id: 'ZM-LAB-1', profile_id: 'PAT-1', testName: 'Iron Profile', phone: '9527272727' }],
    wellnessBookings: [{ id: 'ZM-WEL-1', profile_id: 'PAT-1', testName: 'Men Wellness', phone: '9527272727' }],
    surgeryBookings: [{ id: 'ZM-SRG-1', profile_id: 'PAT-1', surgeryName: 'Cataract Surgery', phone: '9527272727' }],
    physioAppointments: [{ id: 'ZM-PHY-1', profile_id: 'PAT-1', specialty: 'Joint Rehab', phone: '9527272727' }],
    doctorAppointments: [
      { id: 'ZM-DOC-1', profile_id: 'PAT-1', doctorName: 'Dr. Amit Sharma', phone: '9527272727' },
      { id: 'ZM-ORD-99', service_type: 'medicine', phone: '9527272727' }
    ]
  });

  assert.equal(unified.length, 5);
  assert.deepEqual(
    unified.map((u) => u.serviceLabel),
    ['Lab Test', 'Wellness Package', 'Surgery Package', 'Physiotherapy', 'Doctor Appointment']
  );
});

test('filterMedicineOrdersOnly keeps only medicine orders and excludes service bookings', () => {
  const cleaned = filterMedicineOrdersOnly([
    { id: 'ZM-ORD-1', service_type: 'medicine', customer: 'Watson', phone: '9527272727' },
    { id: 'ZM-LAB-1', service_type: 'lab', patientName: 'Watson', phone: '9527272727' },
    { id: 'ZM-DOC-1', doctorName: 'Dr. Amit', phone: '9527272727' }
  ]);
  assert.equal(cleaned.length, 1);
  assert.equal(cleaned[0].id, 'ZM-ORD-1');
});

test('enrichPatientDirectoryCounts and getPatientActivityDetails separate 5-category bookings from medicine orders', () => {
  const patients = [
    {
      rawId: 'PAT-74ea5248-334c-412d-80a4-80508ec908e1',
      id: 'PAT-74ea5248-334c-412d-80a4-80508ec908e1',
      name: 'Watson',
      phone: '9527272727',
      city: 'Guwahati, Assam',
      status: 'Active'
    },
    {
      rawId: 'PAT-7307d568-062f-4f71-9e42-1ed90a3a60b7',
      id: 'PAT-7307d568-062f-4f71-9e42-1ed90a3a60b7',
      name: 'Honey Singh',
      phone: '9645789456',
      city: 'Guwahati, Assam',
      status: 'Active'
    }
  ];

  const allServices = buildUnifiedServiceBookings({
    labBookings: [
      { id: 'ZM-LAB-1', profile_id: 'PAT-74ea5248-334c-412d-80a4-80508ec908e1', phone: '9527272727', testName: 'Iron Profile' },
      { id: 'ZM-LAB-2', phone: '9645789456', testName: 'KFT' }
    ],
    wellnessBookings: [
      { id: 'ZM-WEL-1', phone: '9527272727', testName: 'Mens Wellness' }
    ],
    surgeryBookings: [
      { id: 'ZM-SRG-1', phone: '9527272727', surgeryName: 'Cataract' }
    ],
    physioAppointments: [
      { id: 'ZM-PHY-1', phone: '9527272727', specialty: 'Joint Rehab' }
    ],
    doctorAppointments: [
      { id: 'ZM-DOC-1', phone: '9527272727', doctorName: 'Dr. Amit Sharma' },
      { id: 'ZM-DOC-2', phone: '9645789456', doctorName: 'Dr. Amit Sharma' }
    ]
  });

  const medicineOrders = [
    { id: 'ZM-ORD-1', service_type: 'medicine', phone: '9527272727', items: [{ name: 'Crocin', quantity: 1, price: 35 }] },
    { id: 'ZM-ORD-2', service_type: 'medicine', profile_id: 'PAT-7307d568-062f-4f71-9e42-1ed90a3a60b7', phone: '9645789456' },
    { id: 'ZM-ORD-3', service_type: 'medicine', customer_phone: '+91 9645789456' }
  ];

  const enriched = enrichPatientDirectoryCounts(patients, allServices, medicineOrders);
  assert.equal(enriched[0].bookingsCount, 5);
  assert.equal(enriched[0].ordersCount, 1);

  assert.equal(enriched[1].bookingsCount, 2);
  assert.equal(enriched[1].ordersCount, 2);

  const watsonDetails = getPatientActivityDetails(patients[0], allServices, medicineOrders);
  assert.equal(watsonDetails.serviceBookings.length, 5);
  assert.equal(watsonDetails.medicineOrders.length, 1);
});

test('resolveRegisteredCustomerName replaces generic Patient labels with actual registered account names', () => {
  const profiles = [
    { id: 'PAT-74ea5248-334c-412d-80a4-80508ec908e1', full_name: 'Watson', phone: '9527272727' },
    { id: 'PAT-7307d568-062f-4f71-9e42-1ed90a3a60b7', full_name: 'Honey Singh', phone: '9645789456' }
  ];

  assert.equal(
    resolveRegisteredCustomerName(
      { transaction_id: 'txn_pay_U6S7bt2Mnk4FhG', customer_phone: '9645789456', customer_name: 'Patient' },
      profiles
    ),
    'Honey Singh'
  );
  assert.equal(
    resolveRegisteredCustomerName(
      { transaction_id: 'txn_pay_U7CbgyUEJXLaUh', customer_phone: '9527272727', customer_name: 'Patient' },
      profiles
    ),
    'Watson'
  );
  assert.equal(
    resolveRegisteredCustomerName(
      { transaction_id: 'txn_x', profile_id: 'PAT-74ea5248-334c-412d-80a4-80508ec908e1', customer_name: 'Customer' },
      profiles
    ),
    'Watson'
  );
});
