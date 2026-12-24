import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js'
import { createGateway, safeError } from './gateway.mjs'
import { tools } from './registry.mjs'

async function streamable(request, callTool) {
  const server = new Server(
    { name: 'twiggy-genie', version: '0.1.0' },
    { capabilities: { tools: {} } },
  )
  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools }))
  server.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
    try {
      const result = await callTool(params.name, params.arguments ?? {})
      return { structuredContent: result, content: [{ type: 'text', text: JSON.stringify(result) }] }
    } catch (error) {
      return { isError: true, content: [{ type: 'text', text: safeError(error) }] }
    }
  })

  // One stateless transport per authenticated POST. No mutable cross-user sessions.
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  })
  try {
    await server.connect(transport)
    const response = await transport.handleRequest(request)
    // Drain the JSON response before closing the request-local transport.
    const body = response.body ? await response.arrayBuffer() : null
    return new Response(body, { status: response.status, headers: response.headers })
  } finally {
    await server.close()
  }
}

export function createTwiggyHandler(origin, salesforce) {
  return createGateway({ origin, salesforce, streamable })
}
