import {binding} from './salesforce.mjs'
import {createGateway} from './gateway.mjs'
const origin='https://localhost'
let stage='OAuth'
try {
  const {authorize,salesforce}=binding()
  await authorize()
  console.log('OAuth OK, access token received')
  const handle=createGateway({origin,salesforce:async req=>{
    const res=await salesforce(req)
    console.log('Apex HTTP',res.status)
    return res
  }})
  async function post(path,args,token){
    stage=path
    const res=await handle(new Request(origin+path,{method:'POST',headers:{'content-type':'application/json',
      ...(token && {authorization:'Bearer '+token})},body:JSON.stringify(args)}))
    const data=await res.json()
    console.log(path,res.status,res.ok?'OK':data.error)
    if(!res.ok) throw Error()
    return data
  }
  const {token}=await post('/api/eval/token',{city:'Pune',diet:'veg',allergens:[]})
  const {restaurants}=await post('/api/tools/search_restaurants',{},token)
  if(!restaurants?.length) throw Error()
  console.log('Eligible restaurants:',restaurants.length)
} catch(e){
  console.error(stage,'failed',/^OAuth failed /.test(e.message)?e.message:e.cause?.code??'')
  process.exitCode=1
}
