export function rpc(send,origin,authorization){
  let id=0
  async function invoke(method,params={}){
    const response=await send(new Request(origin+'/mcp',{method:'POST',
      headers:{authorization,'content-type':'application/json',accept:'application/json, text/event-stream'},
      body:JSON.stringify({jsonrpc:'2.0',id:++id,method,params})}))
    if(!response.ok) throw Error('MCP_HTTP_'+response.status)
    const data=await response.json()
    if(data.error || !data.result) throw Error('MCP_PROTOCOL_ERROR')
    if(data.result.isError){
      const code=data.result.content?.[0]?.text
      throw Error(/^[A-Z_]{1,48}$/.test(code)?code:'TOOL_ERROR')
    }
    return data.result
  }
  return {invoke,async call(name,args={}){
    const result=await invoke('tools/call',{name,arguments:args})
    if(!result.structuredContent) throw Error('MISSING_RESULT')
    return result.structuredContent
  }}
}
