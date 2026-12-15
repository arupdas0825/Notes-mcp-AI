if (location.href === 'http://127.0.0.1:8000/#review') {
  chrome.runtime.sendMessage('review').then(draft => {
    if (!draft) return
    if (draft.text.length > 80000) {
      alert('Selection exceeds 80,000 characters. Select a shorter passage.')
      return
    }
    if (!confirm('Review selected ' + draft.provider + ' text in this local journal? Check your account and workspace before saving.')) return
    const start = Date.now()
    const timer = setInterval(() => {
      const button = document.querySelector('#side [data-action="new"]')
      if (Date.now() - start > 120000) {
        clearInterval(timer)
        alert('Selection expired. Select the passage again.')
      } else if (button && !document.querySelector('dialog[open]')) {
        clearInterval(timer)
        button.click()
        setTimeout(() => {
          const form = document.getElementById('compose')
          if (!form) {
            alert('Create a workspace and select the passage again.')
            return
          }
          form.elements.provider.value = draft.provider
          form.elements.body.value = draft.text
          form.elements.title.focus()
        }, 100)
      }
    }, 300)
  })
}
