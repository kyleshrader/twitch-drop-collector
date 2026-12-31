import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { followLiveState } from './live'
import { App } from './app/App'
import { MiniPlayer } from './app/mini/MiniPlayer'

const queryClient = new QueryClient()
followLiveState(queryClient)
// The mini player is its own window on the same page (main/shell/mini-player.ts).
const mini = new URLSearchParams(window.location.search).get('window') === 'mini'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      {mini ? <MiniPlayer /> : <App />}
    </QueryClientProvider>
  </StrictMode>
)
