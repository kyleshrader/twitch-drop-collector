// Asks main for the update card's or row's button.
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { invoke } from '../../ipc'
import { UPDATES_KEY } from '../../live'
import type { UpdateChannel } from './update-state'

export function useUpdateAction(): (channel: UpdateChannel) => void {
  const queryClient = useQueryClient()
  const run = useMutation({
    mutationFn: async (channel: UpdateChannel) => {
      // Restarting answers with no view; the others answer with where the update is now.
      if (channel === 'updates:install') await invoke(channel)
      else queryClient.setQueryData(UPDATES_KEY, await invoke(channel))
    }
  })
  return run.mutate
}
