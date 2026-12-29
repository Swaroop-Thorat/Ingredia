import { createApp } from './app.js'

const app = createApp(process.env.ALLOWED_ORIGINS || 'http://127.0.0.1:5173', process.env)
app.listen(8787, '127.0.0.1', () => {
  console.log('API ready at http://127.0.0.1:8787')
})
