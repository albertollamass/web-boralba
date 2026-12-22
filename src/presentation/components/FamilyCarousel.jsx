import { useCallback, useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import ArrowIcon from './ArrowIcon'

const SPEED = 22

export default function FamilyCarousel({ families, getCatImage }) {
  const viewportRef = useRef(null)
  const trackRef = useRef(null)
  const offset = useRef(0)
  const dragging = useRef(false)
  const moved = useRef(false)
  const startX = useRef(0)
  const startOffset = useRef(0)

  const moveTrack = useCallback((nextOffset) => {
    const track = trackRef.current
    if (!track?.firstElementChild) return
    const cards = track.querySelectorAll('.home-family-card')
    const loop = cards[families.length]?.offsetLeft - cards[0]?.offsetLeft
    if (!loop) return
    nextOffset = ((nextOffset % loop) + loop) % loop
    offset.current = nextOffset
    track.style.transform = `translate3d(${-nextOffset}px, 0, 0)`
  }, [families.length])

  useEffect(() => {
    const viewport = viewportRef.current
    const track = trackRef.current
    if (!viewport || !track || families.length < 2) return

    let frame
    let previous = performance.now()
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')

    const tick = (now) => {
      if (!dragging.current && !viewport.matches(':hover') && !reduced.matches) {
        moveTrack(offset.current + Math.min(now - previous, 50) / 1000 * SPEED)
      }
      previous = now
      frame = requestAnimationFrame(tick)
    }
    const onMouseMove = (event) => {
      if (!dragging.current) return
      const distance = startX.current - event.clientX
      if (Math.abs(distance) > 5) moved.current = true
      if (moved.current) moveTrack(startOffset.current + distance)
    }
    const onMouseUp = () => {
      if (!dragging.current) return
      dragging.current = false
      viewport.classList.remove('is-dragging')
      if (moved.current) window.setTimeout(() => { moved.current = false }, 0)
    }
    window.addEventListener('mousemove', onMouseMove)
    window.addEventListener('mouseup', onMouseUp)
    frame = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('mousemove', onMouseMove)
      window.removeEventListener('mouseup', onMouseUp)
    }
  }, [families.length, moveTrack])

  if (!families.length) return null

  const onPointerDown = (event) => {
    if (event.pointerType === 'mouse') return
    dragging.current = true
    moved.current = false
    startX.current = event.clientX
    startOffset.current = offset.current
  }
  const onPointerMove = (event) => {
    if (!dragging.current) return
    const distance = startX.current - event.clientX
    if (Math.abs(distance) > 5) moved.current = true
    if (moved.current) {
      moveTrack(startOffset.current + distance)
    }
  }
  const endDrag = (event) => {
    dragging.current = false
    viewportRef.current?.classList.remove('is-dragging')
    if (event?.pointerId != null && viewportRef.current?.hasPointerCapture?.(event.pointerId)) {
      viewportRef.current.releasePointerCapture(event.pointerId)
    }
    if (moved.current) window.setTimeout(() => { moved.current = false }, 0)
  }
  const onMouseDown = (event) => {
    if (event.button !== 0) return
    event.preventDefault()
    dragging.current = true
    moved.current = false
    startX.current = event.clientX
    startOffset.current = offset.current
    viewportRef.current.classList.add('is-dragging')
  }
  const moveByCard = (direction) => {
    const first = trackRef.current?.firstElementChild
    if (!first) return
    const step = first.getBoundingClientRect().width + parseFloat(getComputedStyle(trackRef.current).columnGap || '0')
    moveTrack(offset.current + direction * step)
  }

  return (
    <div ref={viewportRef} className="home-products-carousel" aria-label="Familias de productos" tabIndex={0}
      onMouseDown={onMouseDown} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={endDrag}
      onPointerCancel={endDrag} onKeyDown={(event) => {
        if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
          event.preventDefault()
          const track = trackRef.current
          const step = track.firstElementChild.getBoundingClientRect().width + parseFloat(getComputedStyle(track).columnGap || '0')
          moveTrack(offset.current + (event.key === 'ArrowRight' ? step : -step))
        }
      }}>
      <button className="home-carousel-control home-carousel-control--prev" type="button" aria-label="Categoría anterior" onClick={() => moveByCard(-1)}><ArrowIcon direction="left" /></button>
      <div ref={trackRef} className="home-products-grid">
        {[...families, ...families, ...families].map((family, index) => (
          <article className="home-family-card" key={`${family.slug}-${index}`}>
            <Link to={`/categoria/${encodeURIComponent(family.slug)}/`} className="home-family-card-link"
              aria-label={`Ver gama ${family.name}`} onClick={(event) => {
                if (moved.current) {
                  event.preventDefault()
                  moved.current = false
                }
              }}>
              <div className="home-product-image">
                <img src={getCatImage(family.slug)} alt={family.name} loading="lazy" draggable={false} />
              </div>
              <div className="home-family-card-info"><h3>{family.name}</h3></div>
            </Link>
          </article>
        ))}
      </div>
      <button className="home-carousel-control home-carousel-control--next" type="button" aria-label="Categoría siguiente" onClick={() => moveByCard(1)}><ArrowIcon /></button>
    </div>
  )
}
