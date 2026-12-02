// Where a visitor can propose a new technology or a change to an existing one.
// Used by the "Propose change" dialog on the radar page.

const REPOSITORY_URL = 'https://github.com/tobiashofmann/sap-dev-tech-radar'

/** The contribution rules: what a valid proposal contains. */
export const CONTRIBUTING_URL = `${REPOSITORY_URL}/blob/main/CONTRIBUTING.md`

/** A new GitHub issue, nothing prefilled. */
export const NEW_ISSUE_URL = `${REPOSITORY_URL}/issues/new`

/**
 * A Microsoft form to suggest a change or a new technology. The dialog only
 * shows the form section when this is set.
 */
export const PROPOSAL_FORM_URL = 'https://forms.cloud.microsoft/r/dUJLw00yNw'
