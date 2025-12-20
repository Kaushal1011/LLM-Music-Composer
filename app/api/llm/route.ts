import { NextRequest, NextResponse } from 'next/server'
import { getMelody } from '@/lib/llm'
import { rateLimiter } from '@/lib/rateLimiter'

export async function POST(req: NextRequest) {
  const ip =
    req.headers.get('x-forwarded-for') ||
    'anonymous'

  try {
    await rateLimiter.consume(ip)
    // disable unused eslint rule
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
  } catch (err) {
    return NextResponse.json(
      { error: 'Too many requests. Please wait a minute.' },
      { status: 429 }
    )
  }
  console.log(`Rate limit passed for ${ip}`)

  try {
    const body = await req.json()
    
    if (!body || typeof body.prompt !== 'string' || body.prompt.trim().length === 0) {
      return NextResponse.json(
        { error: 'Invalid request: prompt is required and must be a non-empty string' },
        { status: 400 }
      )
    }

    const data = await getMelody(body.prompt)
    return NextResponse.json(data)
  } catch (err) {
    console.error('Error in /api/llm:', err)
    const errorMessage = err instanceof Error ? err.message : 'Internal server error'
    return NextResponse.json(
      { error: errorMessage },
      { status: 500 }
    )
  }
}
