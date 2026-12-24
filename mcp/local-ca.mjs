import {setDefaultCACertificates} from 'node:tls'
import {readFileSync} from 'node:fs'
// Restrict local check processes to the loopback certificate only.
setDefaultCACertificates([readFileSync(new URL('../.local-twiggy.pem',import.meta.url),'utf8')])
