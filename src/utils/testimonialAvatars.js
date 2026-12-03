export const MALE_AVATARS = [
  'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=200&q=80',
  'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=200&q=80',
  'https://images.unsplash.com/photo-1492562080023-ab3db95bfbce?auto=format&fit=crop&w=200&q=80',
];

export const FEMALE_AVATARS = [
  'https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=200&q=80',
  'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=200&q=80',
  'https://images.unsplash.com/photo-1517841905240-472988babdf9?auto=format&fit=crop&w=200&q=80',
];

const FEMALE_FIRST_NAMES = new Set([
  'sneha', 'priya', 'ananya', 'meera', 'pooja', 'puja', 'neha', 'kavita',
  'sunita', 'anjali', 'divya', 'rekha', 'ritu', 'nidhi', 'swati', 'shreya',
  'aarti', 'arti', 'kiran', 'isha', 'aditi', 'tanvi', 'nisha', 'radha',
  'rani', 'sita', 'geeta', 'gita', 'maya', 'simran', 'komal', 'palak',
  'sakshi', 'khushi', 'aishwarya', 'akanksha', 'amrita', 'anita', 'ankita',
  'anu', 'anushka', 'aparna', 'archana', 'asha', 'ashwini', 'avani', 'ayushi',
  'bhavna', 'bhumi', 'deepika', 'deepti', 'disha', 'diya', 'ekta', 'fatima',
  'garima', 'gauri', 'gayatri', 'hema', 'himani', 'ishita', 'jaya', 'juhi',
  'jyoti', 'kajal', 'kalpana', 'kanchan', 'kavya', 'kirti', 'kriti', 'lakshmi',
  'lata', 'laxmi', 'madhu', 'madhuri', 'mamta', 'manisha', 'manju', 'mansi',
  'meena', 'meenakshi', 'megha', 'monika', 'muskan', 'namrata', 'nandini',
  'neelam', 'neetu', 'nikita', 'pallavi', 'parul', 'payal', 'pinky', 'prachi',
  'pragya', 'preeti', 'prerna', 'priyanka', 'rachna', 'radhika', 'rashmi',
  'reema', 'reena', 'renu', 'richa', 'riddhi', 'ritika', 'riya', 'rohini',
  'roshni', 'ruchi', 'rupali', 'saloni', 'sandhya', 'sangeeta', 'sanjana',
  'sapna', 'sarita', 'seema', 'shalini', 'shilpa', 'shivani', 'shobha',
  'shraddha', 'shruti', 'shweta', 'smriti', 'sonali', 'sonam', 'sonia',
  'srishti', 'sudha', 'sujata', 'suman', 'supriya', 'sushma', 'tanya', 'tara',
  'trisha', 'uma', 'urvashi', 'usha', 'vaishali', 'vandana', 'varsha', 'veena',
  'vidya', 'yamini', 'zoya', 'barnali', 'bornali', 'mousumi', 'arpita', 'susmita',
]);

const MALE_FIRST_NAMES = new Set([
  'amit', 'ajayendra', 'ajay', 'rahul', 'rohit', 'vikram', 'vikramjit', 'rupam',
  'sanjay', 'rajesh', 'ankit', 'honey', 'watson', 'arjun', 'aman', 'ankur',
  'ashish', 'deepak', 'gaurav', 'harsh', 'kapil', 'karan', 'manish', 'mohit',
  'nikhil', 'pankaj', 'prashant', 'ravi', 'rohan', 'sachin', 'sahil', 'sumit',
  'suresh', 'tarun', 'varun', 'vijay', 'vikas', 'vivek', 'yash', 'abhay',
  'abhishek', 'aditya', 'akash', 'alok', 'anand', 'anil', 'arvind', 'ashok',
  'ayush', 'bharat', 'chetan', 'dev', 'dinesh', 'hemant', 'ishaan', 'jai',
  'kamal', 'kartik', 'kunal', 'lokesh', 'madhav', 'mahesh', 'mayank', 'mukesh',
  'narendra', 'naveen', 'nitin', 'pradeep', 'pramod', 'pranav', 'raj', 'rajeev',
  'rakesh', 'ramesh', 'ranjit', 'rishabh', 'samir', 'sandeep', 'satish', 'shivam',
  'siddharth', 'shubham', 'subham', 'sunil', 'suraj', 'tushar', 'uday', 'umesh',
  'vaibhav', 'vinay', 'vinod', 'vishal', 'yogesh', 'krishna', 'surya', 'shiva',
  'bimal', 'bhaskar', 'pranjal', 'partha',
]);

export function inferTestimonialGender(name = '', explicitGender = '') {
  const g = String(explicitGender || '').trim().toLowerCase();
  if (g === 'female' || g === 'f' || g === 'woman') return 'female';
  if (g === 'male' || g === 'm' || g === 'man') return 'male';

  const normalized = String(name || '').trim().toLowerCase();
  const tokens = normalized.replace(/[^a-z.\s]/g, ' ').split(/\s+/).filter(Boolean);
  if (tokens.some(t => ['mrs', 'mrs.', 'ms', 'ms.', 'miss', 'smt', 'smt.', 'kumari'].includes(t))) {
    return 'female';
  }
  if (tokens.some(t => ['mr', 'mr.', 'shri'].includes(t))) {
    return 'male';
  }
  const cleanTokens = tokens.filter(t => !['dr', 'dr.', 'prof', 'prof.'].includes(t));
  const firstName = (cleanTokens[0] || '').replace(/\./g, '');
  if (!firstName) return 'male';
  if (FEMALE_FIRST_NAMES.has(firstName)) return 'female';
  if (MALE_FIRST_NAMES.has(firstName)) return 'male';
  if (/(endra|esh|jit|deep|kant|nath|dev|kumar|veer)$/.test(firstName)) return 'male';
  if (/(ika|ita|ini|ya|ee|a|i)$/.test(firstName)) return 'female';
  return 'male';
}

export function pickTestimonialAvatar(review = {}, counters = { male: 0, female: 0 }) {
  const explicitAvatar = review.avatar || review.avatar_url || review.image_url || '';
  if (explicitAvatar) return explicitAvatar;
  const reviewerName = review.author || review.patientName || review.name || 'Patient';
  const gender = inferTestimonialGender(reviewerName, review.gender);
  if (gender === 'female') {
    const img = FEMALE_AVATARS[counters.female % FEMALE_AVATARS.length];
    counters.female += 1;
    return img;
  }
  const img = MALE_AVATARS[counters.male % MALE_AVATARS.length];
  counters.male += 1;
  return img;
}
