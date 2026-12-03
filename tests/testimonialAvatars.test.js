import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FEMALE_AVATARS,
  MALE_AVATARS,
  inferTestimonialGender,
  pickTestimonialAvatar,
} from '../src/utils/testimonialAvatars.js';

test('testimonial avatars match reviewer gender for Amit Verma, Ajayendra Shekhar, and Sneha Singh', () => {
  assert.equal(inferTestimonialGender('Amit Verma'), 'male');
  assert.equal(inferTestimonialGender('Ajayendra Shekhar'), 'male');
  assert.equal(inferTestimonialGender('Sneha Singh'), 'female');

  const counters = { male: 0, female: 0 };
  const amitAvatar = pickTestimonialAvatar({ author: 'Amit Verma' }, counters);
  const ajayendraAvatar = pickTestimonialAvatar({ author: 'Ajayendra Shekhar' }, counters);
  const snehaAvatar = pickTestimonialAvatar({ author: 'Sneha Singh' }, counters);

  assert.ok(MALE_AVATARS.includes(amitAvatar), 'Amit Verma should receive a male avatar');
  assert.ok(MALE_AVATARS.includes(ajayendraAvatar), 'Ajayendra Shekhar should receive a male avatar');
  assert.notEqual(amitAvatar, ajayendraAvatar, 'Consecutive male testimonials should rotate distinct male avatars');
  assert.ok(FEMALE_AVATARS.includes(snehaAvatar), 'Sneha Singh should receive a female avatar');
});

test('pickTestimonialAvatar honors explicit avatar when present', () => {
  const custom = '/api/storage/file?bucket=avatars&path=custom.jpg';
  assert.equal(
    pickTestimonialAvatar({ author: 'Amit Verma', avatar: custom }, { male: 0, female: 0 }),
    custom
  );
});
