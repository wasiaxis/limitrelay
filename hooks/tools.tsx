// Speak and picture as two coloured buttons right after the line of limits under the prompt. A press is sent to
// register.tsx, which does the work; over a button, the row below says what it is.
import type { ClientSurface } from 'claude-code'

type Props = { live: boolean; busy: boolean; time: string; words: boolean; keys: boolean }

export default function Tools(props: Props, surface: ClientSurface<string>) {
  const { Box, Text } = surface.elements
  const over = surface.state ?? ''
  const wide = props.words ? 18 : 11
  const half = props.words ? 8 : 5.5
  surface.onPointer(e => {
    const on = e.type === 'leave' ? '' : e.x < half ? 'speak' : 'picture'
    if (e.type === 'down' && e.button === 'left' && on) surface.post({ press: on })
    if (on !== over) surface.setState(on)
  })
  const said = props.live ? (over === 'speak' ? 'done' : `● ${props.time}`) : props.busy ? '…' : over && props.keys ? (over === 'speak' ? 'F2 speak' : 'F4 picture') : over
  const rest = !said && props.keys // nothing to say: the two keys, each under its button
  return (
    <Box flexDirection="column" width={wide}>
      <Text>
        <Text color="#ffffff" backgroundColor={props.live ? '#e5484d' : over === 'speak' ? '#f0906c' : '#d97757'} bold>{props.words ? (props.live ? ' done  ' : ' speak ') : ' 🎤  '}</Text>
        {' '}
        <Text color="#ffffff" backgroundColor={over === 'picture' ? '#6ea8fe' : '#3b82f6'} bold>{props.words ? ' picture  ' : ' 📷  '}</Text>
      </Text>
      <Text color={props.live ? 'error' : undefined} bold={props.live} dimColor={!props.live}>{rest ? (props.words ? '  F2      F4' : '  F2    F4') : said.padStart(over === 'speak' || props.live ? 0 : wide)}</Text>
    </Box>
  )
}
