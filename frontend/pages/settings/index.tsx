import { useContext, useMemo } from 'react'
import PageWithTabs from 'src/common/PageWithTabs'
import Title from 'src/common/Title'
import CurrentUserContext from 'src/contexts/currentUserContext'
import AuthenticationTab from 'src/settings/authentication/AuthenticationTab'
import ProfileTab from 'src/settings/ProfileTab'

export default function Settings() {
  const currentUser = useContext(CurrentUserContext)

  const tabs = useMemo(
    () => [
      { title: 'Profile', path: 'profile', view: <ProfileTab user={currentUser} /> },
      { title: 'Authentication', path: 'authentication', view: <AuthenticationTab /> },
    ],
    [currentUser],
  )

  return (
    <>
      <Title text='Settings' />
      <PageWithTabs title='Settings' tabs={tabs} />
    </>
  )
}
