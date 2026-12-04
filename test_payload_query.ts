import { getPayload } from 'payload';
import config from './src/payload.config';

async function test() {
  const payload = await getPayload({ config });
  
  // Test find by email
  console.log('=== Testing find by email ===');
  try {
    const users = await payload.find({
      collection: 'users',
      where: {
        email: { equals: 'payload-admin@test.com' },
      },
      overrideAccess: true,
    });
    console.log('Users with email:', JSON.stringify(users.docs, null, 2));
  } catch (e) {
    console.log('Error finding by email:', e.message);
  }
  
  // Test findByID for user 150
  console.log('\n=== Testing findByID for user 150 ===');
  try {
    const user150 = await payload.findByID({
      collection: 'users',
      id: 150,
      overrideAccess: true,
    });
    console.log('User 150:', JSON.stringify(user150, null, 2));
  } catch (e) {
    console.log('Error finding user 150:', e.message);
  }
  
  // Test findByID for user 159
  console.log('\n=== Testing findByID for user 159 ===');
  try {
    const user159 = await payload.findByID({
      collection: 'users',
      id: 159,
      overrideAccess: true,
    });
    console.log('User 159:', JSON.stringify(user159, null, 2));
  } catch (e) {
    console.log('Error finding user 159:', e.message);
  }
  
  // Test find accounts for user 150
  console.log('\n=== Testing find accounts for user 150 ===');
  try {
    const accounts = await payload.find({
      collection: 'accounts',
      where: {
        user: { equals: 150 },
      },
      overrideAccess: true,
    });
    console.log('Accounts for user 150:', JSON.stringify(accounts.docs, null, 2));
  } catch (e) {
    console.log('Error finding accounts for user 150:', e.message);
  }
  
  // Test find accounts for user 159
  console.log('\n=== Testing find accounts for user 159 ===');
  try {
    const accounts = await payload.find({
      collection: 'accounts',
      where: {
        user: { equals: 159 },
      },
      overrideAccess: true,
    });
    console.log('Accounts for user 159:', JSON.stringify(accounts.docs, null, 2));
  } catch (e) {
    console.log('Error finding accounts for user 159:', e.message);
  }
  
  process.exit(0);
}

test().catch(console.error);
