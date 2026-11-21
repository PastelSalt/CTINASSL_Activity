import { gsap } from 'gsap'

/**
 * Plain-timer safety net for entrance timelines made of from() tweens, which hide content until they run.
 * If the intro has not completed after `ms` (slow or throttled animation ticker, killed timeline), jump it to
 * the end and clear the inline start styles on its targets so nothing stays hidden.
 * Returns a cleanup that cancels the timer.
 */
export function introFailsafe(intro, ms = 3000) {
  const targets = [...new Set(intro.getChildren(false, true, false).flatMap((tween) => tween.targets()))]
  let done = false
  intro.eventCallback('onComplete', () => { done = true })
  const timer = window.setTimeout(() => {
    if (done) return
    intro.progress(1)
    gsap.set(targets, { clearProps: 'opacity,transform,translate,rotate,scale' })
  }, ms)
  return () => window.clearTimeout(timer)
}
