import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'

const read = path => readFile(new URL(path, import.meta.url))
export async function catalog(){
  const load = async name => JSON.parse(await read('../data/twiggy_genie_v1/'+name+'.json'))
  const restaurants = await load('restaurants'), dishes = await load('dishes')
  return restaurants.map(({id,name,city,cuisine,is_open,rating,price_band})=>({
    id,name,city,cuisine,is_open,rating,price_band,
    dishes:dishes.filter(d=>d.restaurant_id===id)
  }))
}
const files = new Map([['/','html'],['/style.css','css'],['/app.mjs','javascript'],['/client.mjs','javascript'],['/bowl.svg','svg']])
export async function assets({url},res,connected=false){
  res.setHeader('Content-Security-Policy',"default-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'")
  res.setHeader('Cache-Control','no-store')
  try {
    if(url==='/reference.json' && !connected){
      res.setHeader('Content-Type','application/json')
      return res.end(JSON.stringify(await catalog()))
    }
    if(!files.has(url)){res.writeHead(404);return res.end()}
    const type=files.get(url)
    res.setHeader('Content-Type',type==='svg'?'image/svg+xml':'text/'+type+'; charset=utf-8')
    const file=await read(url==='/'?'index.html':url.slice(1))
    res.end(connected && url==='/' ? file.toString().replace('<html lang="en">','<html lang="en" data-connected="true">') : file)
  } catch {res.writeHead(503);res.end()}
}
export const server = createServer((req,res)=>assets(req,res))
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)
  server.listen(4173,'127.0.0.1',()=>console.log('http://127.0.0.1:4173'))
