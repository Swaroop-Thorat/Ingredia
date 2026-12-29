import { httpServerHandler } from 'cloudflare:node'
import { env } from 'cloudflare:workers'
import { createApp } from './app.js'

const port = 3000
createApp(env.ALLOWED_ORIGINS, env).listen(port)
export default httpServerHandler({ port })
