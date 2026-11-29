import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import fibre from './paper/fibre.png'
import { CanvasStage } from './ui/CanvasStage'
import { RenderProvider, type Renderers, inlineStills } from './ui/render'
import './styles/app.css'

const container = document.getElementById('root')
if (!container) throw new Error('Missing #root element')

const renderers: Renderers = {
  still: inlineStills(fibre),
  stage: (p) => <CanvasStage {...p} texHref={fibre} />,
}

createRoot(container).render(
  <StrictMode>
    <RenderProvider value={renderers}>
      <App />
    </RenderProvider>
  </StrictMode>,
)
