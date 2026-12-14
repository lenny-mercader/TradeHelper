import { NewsSection } from '../components/NewsSection'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { useT } from '../i18n/context'

export function NewsPage() {
  const t = useT()
  useDocumentTitle(t.news.title)
  return (
    <>
      <header className="page-intro">
        <span className="eyebrow">{t.news.eyebrow}</span>
        <h1>{t.news.title}</h1>
        <p className="muted">{t.news.intro}</p>
      </header>
      <NewsSection limit={15} />
    </>
  )
}
