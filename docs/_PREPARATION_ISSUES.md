# Goal
This goal of this file is only to prepare the issues by human for future implementation. No agent should read it and work on it.

## The order of implementation
We are starting from the moment when basic screen and the user login are implemented.
The subsequent functions of the application will be implemented in following order:
1. Creation of plays managed by the logged-in user
2. Showing of the calendar of plays of currently logged-in user with enabled switch to see plays organized by the user in calendar only (or with different color)
3. Requesting a replacement by the team manager
4. Application to replacement by any of the players
5. Showing the upcoming and uncleared replacements
6. Management of debts between players (who owns whom what money)
7. User setup
8. Language mutation to Slovak language
9. Biometric login

### Idea: Creation of Teams and My Teams screen
**Idea name:** Creation of Teams and My Teams screen

**Idea text:**
This is related with the screen "My Teams".
The screen should show by default the list of active teams where currently logged-in user is set either as an owner or as a player.
Owner/Player only setups should be distinguished by color or by sections of the list.
The list should be ordered by year (latest first), season (summer first), day of the week (Monday first) and time (earlier first).

There should be two buttons (at the top of the list) "Add Team", "Manage Teams".
In this issue we implement the "Add Team" button functionality. The "Manage Teams" functionality will come in later issues.
Upon clicking on Add Team, user will be enabled to enter following data, defining the team:
   - Season (winter or summer) / year (here default should be current year, the season will be chosen from Summer and Winter)
   - playground place (Short name, max 2 words. Typical places are "Draždiak", "Patrónka", "Slávia")
   - Court number (2 characters max)
   - day of the week (Monday till Sunday)
   - time of start (Selected by time picker)
   - time of the end (Selected by time picker)
   - Season start date (Selected by calendar picker)
   - Season end date (Selected by calendar picker)
   - Total charge for the court (Amount in EUR)
   - Charge per person (Amount in EUR)
Then the user would define the team members. He will either select them from all application users (some intellisense should be enabled) or will add them manually via setting of e-mail address or whatsapp account.
Upon clicking "Save" the new record will be entered into the database.
The team saved by default in state "Active". The deactivation of the team will be part of the future features.
User that created the team will be set as an owner of it.

The screen "My Teams" will refresh to show the new team in a shortened form, showing in the list only:
    - Season (W/S)/year (2 digits)
    - Place/Court number
    - Day of the week (short)
    - Start time / End time
    - Number of players
When user clicks on the team in the list, the list of players will roll down, showing the list of players that are assigned to the play. The user that is creator will be shown first and marked as bold.
Clicking again on the team record the list rolls back up.

There should be a switch to show also non-active teams to be ready for future implementations. The switch can be shown at the top of the list.

**Who benefits:**
- Every player that can create his own team. The screen will show clearly what teams are created at what times and with what members.
- Every player that can see the teams in which he plays and when he plays with whom.
- 
**Constraints:**

**Issue number:**

**Issue status:** (not entered, in progress, implemented)


### Idea: Manage Teams
**Idea name:**

**Idea text:**
3. manage owned team
   - add user
   - remove user
   - send a notification to all members

**Who benefits:**

**Constraints:**

**Issue number:**

**Issue status:** (not entered, in progress, implemented)


### Idea: Template
**Idea name:**

**Idea text:**

**Who benefits:**

**Constraints:**

**Issue number:**

**Issue status:** (not entered, in progress, implemented)


### Idea: Template
**Idea name:**

**Idea text:**

**Who benefits:**

**Constraints:**

**Issue number:**

**Issue status:** (not entered, in progress, implemented)


### Idea: Template
**Idea name:**

**Idea text:**

**Who benefits:**

**Constraints:**

**Issue number:**

**Issue status:** (not entered, in progress, implemented)


### Idea: Template
**Idea name:**

**Idea text:**

**Who benefits:**

**Constraints:**

**Issue number:**

**Issue status:** (not entered, in progress, implemented)


