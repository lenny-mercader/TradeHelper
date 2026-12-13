import { NewsSection } from '../components/NewsSection'
import { useDocumentTitle } from '../hooks/useDocumentTitle'

export function NewsPage() {
  useDocumentTitle('Actualité')
  return (
    <>
      <header className="page-intro">
        <span className="eyebrow">La presse financière</span>
        <h1>Actualité</h1>
        <p className="muted">
          Les 15 derniers articles de chaque source, en anglais. Ils s’ouvrent dans un nouvel
          onglet.
        </p>
      </header>
      <NewsSection limit={15} title="" />
    </>
  )
}
