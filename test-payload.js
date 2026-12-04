const { getPayload } = require('payload')
const config = require('./dist/payload.config.js').default

async function test() {
  const payload = await getPayload({ config })
  
  // Try to find user by email
  const result = await payload.find({
    collection: 'users',
    where: {
      email: { equals: 'payload-admin@test.com' }
    },
    overrideAccess: true,
  })
  
  console.log('Find by email result:', JSON.stringify(result, null, 2))
  
  // Try to find user by ID 150
  const user150 = await payload.findByID({
    collection: 'users',
    id: 150,
    overrideAccess: true,
  })
  
  console.log('Find by ID 150:', JSON.stringify(user150, null, 2))
  
  // Try to find user by ID 159
  try {
    const user159 = await payload.findByID({
      collection: 'users',
      id: 159,
      overrideAccess: true,
    })
    console.log('Find by ID 159:', JSON.stringify(user159, null, 2))
  } catch (e) {
    console.log('Find by ID 159 error:', e.message)
  }
  
  process.exit(0)
}

test().catch(console.error)
