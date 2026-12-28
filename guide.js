for (const sample of document.querySelectorAll('.sample')) {
  if (!navigator.clipboard) break
  const button = document.createElement('button')
  button.textContent = 'Copy'
  button.setAttribute('aria-live', 'polite')
  button.onclick = async () => {
    try {
      await navigator.clipboard.writeText(sample.querySelector('code').textContent)
      button.textContent = 'Copied'
    } catch {
      const range = document.createRange()
      range.selectNodeContents(sample.querySelector('code'))
      window.getSelection().removeAllRanges()
      window.getSelection().addRange(range)
      button.textContent = 'Selected'
    }
    setTimeout(() => { button.textContent = 'Copy' }, 1800)
  }
  sample.querySelector('.bar').append(button)
}
const links = [...document.querySelectorAll('aside a')]
const picker = document.createElement('select')
picker.setAttribute('aria-label', 'Jump to chapter')
for (const link of links) picker.add(new Option(link.textContent.trim(), link.hash))
const holder = document.createElement('div')
holder.className = 'chapter-picker'
holder.append(picker)
document.querySelector('aside').before(holder)
picker.onchange = () => { location.hash = picker.value; markChapter() }
function markChapter() {
  const current = links.filter(link => document.querySelector(link.hash).getBoundingClientRect().top <= 80).pop() || links[0]
  if (picker.value !== current.hash) picker.value = current.hash
  for (const link of links) {
    if (link === current) link.setAttribute('aria-current', 'location')
    else link.removeAttribute('aria-current')
  }
}
markChapter()
addEventListener('scroll', markChapter, {passive:true})

const trial = document.querySelector('#trial')
if (trial) {
  const title = trial.querySelector('input')
  const result = trial.querySelector('output')
  function checkTitle() {
    const text = title.value
    const length = [...text].length
    let message = 'OK'
    if (!length) message = 'Write a title'
    else if (text.includes('\t')) message = 'Use one line without tabs'
    else if (text.startsWith(' ') || text.endsWith(' ')) message = 'Remove spaces at the edges'
    else if (length > 20) message = 'Over limit by ' + (length - 20)
    else if (!text.startsWith('APP-')) message = 'Start with APP-'
    else if (text === 'APP-') message = 'Add a summary after the prefix'
    result.value = message + ' · ' + length + '/20'
  }
  title.oninput = checkTitle
  trial.querySelector('button').onclick = () => {
    title.value = title.defaultValue
    checkTitle()
    title.focus()
  }
  trial.hidden = false
  checkTitle()
}
