// English UI text. Each namespace in ./messages keeps its English and Bulgarian side by side.
import * as common from './messages/common';
import * as auth from './messages/auth';
import * as home from './messages/home';
import * as library from './messages/library';
import * as add from './messages/add';
import * as profile from './messages/profile';
import * as story from './messages/story';
import * as room from './messages/room';
import * as discover from './messages/discover';
import * as safety from './messages/safety';
import * as finishing from './messages/finishing';
import * as notifications from './messages/notifications';
import * as covers from './messages/covers';
import * as account from './messages/account';
import * as admin from './messages/admin';
import * as moderation from './messages/moderation';
import * as legal from './messages/legal';
import * as goodreads from './messages/goodreads';
import * as biblioman from './messages/biblioman';
import * as journal from './messages/journal';
import * as readings from './messages/readings';
import * as year from './messages/year';
import * as adminStory from './messages/adminStory';
import * as friends from './messages/friends';
import * as addCover from './messages/addCover';
import * as together from './messages/together';

export const en = { ...common.en, ...auth.en, ...home.en, ...library.en, ...add.en, ...profile.en, ...story.en, ...room.en, ...discover.en, ...safety.en, ...finishing.en, ...notifications.en, ...covers.en, ...account.en, ...admin.en, ...moderation.en, ...legal.en, ...goodreads.en, ...journal.en, ...readings.en, ...year.en, ...biblioman.en, ...adminStory.en, ...friends.en, ...addCover.en, ...together.en };

export type MessageKey = keyof typeof en;
