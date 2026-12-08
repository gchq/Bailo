import { useContext } from 'react'
import Forbidden from 'src/common/Forbidden'
import PageWithTabs from 'src/common/PageWithTabs'
import Title from 'src/common/Title'
import CurrentUserContext from 'src/contexts/currentUserContext'
import EntryMetrics from 'src/metrics/EntryMetrics'
import OverviewMetrics from 'src/metrics/OverviewMetrics'
import PolicyMetrics from 'src/metrics/PolicyMetrics'
import { Roles } from 'types/types'

export default function Metrics() {
  const currentUser = useContext(CurrentUserContext)

  const tabs = [
    {
      title: 'Overview',
      path: 'overview',
      view: <OverviewMetrics />,
    },
    {
      title: 'Policy',
      path: 'policy',
      view: <PolicyMetrics />,
    },
    {
      title: 'Entries',
      path: 'entries',
      view: <EntryMetrics />,
    },
  ]

  if (!currentUser.systemRoles?.includes(Roles.Compliance)) {
    return (
      <>
        <Title text='Metrics' />
        <Forbidden errorMessage='Only users with the compliance role can view metrics.' />
      </>
    )
  }

  return (
    <>
      <Title text='Metrics' />
      <PageWithTabs title='Metrics' tabs={tabs} />
    </>
  )
}
