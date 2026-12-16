import { HttpErrorResponse } from '@angular/common/http';
import { HANDLED_STATUSES } from '../interceptors/error-handling';
import {
  describeHttpError,
  HttpAction,
  httpErrorContext,
  isHandledHttpError,
} from './http-error-messages';

// Texte unique des écritures : un refus ne révèle jamais sa cause
const WRITE_DENIED_TEXT = 'Action impossible : élément introuvable ou accès refusé.';
// Texte des créations : pas de ressource existante, donc pas de « introuvable »
const CREATE_DENIED_TEXT = 'Création impossible : accès refusé.';
const LOAD_FORBIDDEN_TEXT = "Vous n'avez pas accès à la liste des véhicules.";
const DELETE_CONFLICT_TEXT =
  'Ce véhicule a des réservations à venir ou en cours : annulez-les avant de le supprimer.';
const USERS_FORBIDDEN_TEXT = "Vous n'avez pas accès à la liste des utilisateurs.";

function httpError(status: number, body: unknown = null): HttpErrorResponse {
  return new HttpErrorResponse({ status, error: body });
}

describe('describeHttpError', () => {
  it('describes a 404 when deleting a vehicle with the single not-found-or-denied text, never the API body', () => {
    const message = describeHttpError(httpError(404, 'Vehicle not found'), 'delete-vehicle');

    expect(message).toBe(WRITE_DENIED_TEXT);
    expect(message).not.toContain('Vehicle not found');
  });

  it('describes a 403 when deleting a vehicle with the single not-found-or-denied text, never the API body', () => {
    const message = describeHttpError(httpError(403, 'Forbidden by API'), 'delete-vehicle');

    expect(message).toBe(WRITE_DENIED_TEXT);
    expect(message).not.toContain('Forbidden by API');
  });

  // Le texte est fixe : le corps texte brut de l'API n'est jamais affiché
  it('describes active reservations on a 409 when deleting, distinct from the 403 and 404 texts', () => {
    const message = describeHttpError(
      httpError(409, 'Vehicle has active reservations'),
      'delete-vehicle',
    );

    expect(message).toBe(DELETE_CONFLICT_TEXT);
    expect(message).not.toBe(describeHttpError(httpError(403), 'delete-vehicle'));
    expect(message).not.toBe(describeHttpError(httpError(404), 'delete-vehicle'));
  });

  // Le 403 et le 404 de toute écriture donnent le même texte, sans révéler la cause
  it.each<HttpAction>([
    'delete-vehicle',
    'create-reservation',
    'handover-reservation',
    'return-reservation',
    'cancel-reservation',
    'update-vehicle',
    'update-vehicle-status',
    'delete-user',
    'update-user',
  ])('shares the general text between the 403 and the 404 of %s', (action: HttpAction) => {
    const forbidden = describeHttpError(httpError(403, 'Forbidden by API'), action);
    const notFound = describeHttpError(httpError(404, 'Not found in API'), action);

    expect(forbidden).toBe(WRITE_DENIED_TEXT);
    expect(notFound).toBe(WRITE_DENIED_TEXT);
    expect(forbidden).not.toContain('Forbidden by API');
    expect(notFound).not.toContain('Not found in API');
  });

  it('words a 403 differently for loading the list and for deleting', () => {
    const load = describeHttpError(httpError(403), 'load-vehicles');

    expect(load).toBe(LOAD_FORBIDDEN_TEXT);
    expect(load).not.toBe(describeHttpError(httpError(403), 'delete-vehicle'));
  });

  // Les autres statuts donnent le message générique, jamais le corps de l'API
  it.each<[HttpAction, number]>([
    ['delete-vehicle', 418],
    ['delete-vehicle', 500],
    ['load-vehicles', 404],
  ])(
    'returns exactly the generic message and never the API body for %s with status %i',
    (action, status) => {
      const message = describeHttpError(httpError(status, { message: 'SQL boom' }), action);

      expect(message).toBe('Une erreur est survenue');
      expect(message).not.toContain('SQL boom');
    },
  );
});

describe('describeHttpError for load-users', () => {
  // Texte propre à la liste des utilisateurs, distinct de celui des véhicules
  it('describes missing rights on a 403 when loading the users list', () => {
    const message = describeHttpError(httpError(403), 'load-users');

    expect(message).toBe(USERS_FORBIDDEN_TEXT);
    expect(message).not.toBe(describeHttpError(httpError(403), 'load-vehicles'));
  });

  // Les autres statuts donnent le message générique, jamais le corps de l'API
  it.each([404, 418, 500])(
    'returns exactly the generic message and never the API body for load-users with status %i',
    (status) => {
      const message = describeHttpError(httpError(status, { message: 'SQL boom' }), 'load-users');

      expect(message).toBe('Une erreur est survenue');
      expect(message).not.toContain('SQL boom');
    },
  );
});

describe('describeHttpError for load-reservations', () => {
  // Texte propre à la liste des réservations, distinct de celui des véhicules et des utilisateurs
  it('describes missing rights on a 403 when loading the reservations list', () => {
    const message = describeHttpError(httpError(403), 'load-reservations');

    expect(message).toBe("Vous n'avez pas accès à la liste des réservations.");
    expect(message).not.toBe(describeHttpError(httpError(403), 'load-vehicles'));
    expect(message).not.toBe(describeHttpError(httpError(403), 'load-users'));
  });

  // Les autres statuts donnent le message générique, jamais le corps de l'API
  it.each([404, 418, 500])(
    'returns exactly the generic message and never the API body for load-reservations with status %i',
    (status: number) => {
      const message = describeHttpError(
        httpError(status, { message: 'SQL boom' }),
        'load-reservations',
      );

      expect(message).toBe('Une erreur est survenue');
      expect(message).not.toContain('SQL boom');
    },
  );
});

describe('describeHttpError for load-dashboard', () => {
  // Texte propre au tableau de bord, distinct de celui des trois listes
  it('describes missing rights on a 403 when loading the dashboard', () => {
    const message = describeHttpError(httpError(403), 'load-dashboard');

    expect(message).toBe("Vous n'avez pas accès au tableau de bord.");
    expect(message).not.toBe(describeHttpError(httpError(403), 'load-vehicles'));
    expect(message).not.toBe(describeHttpError(httpError(403), 'load-users'));
    expect(message).not.toBe(describeHttpError(httpError(403), 'load-reservations'));
  });

  // Les autres statuts donnent le message générique, jamais le corps de l'API
  it.each([404, 418, 500])(
    'returns exactly the generic message and never the API body for load-dashboard with status %i',
    (status: number) => {
      const message = describeHttpError(
        httpError(status, { message: 'SQL boom' }),
        'load-dashboard',
      );

      expect(message).toBe('Une erreur est survenue');
      expect(message).not.toContain('SQL boom');
    },
  );
});

const GENERIC_400_TEXT = "Les informations saisies n'ont pas pu être validées. Veuillez réessayer.";
const CREATE_USER_CONFLICT_TEXT = 'Cette adresse email est déjà utilisée.';

describe('describeHttpError for create-vehicle', () => {
  it('describes a validation failure on a 400 with the generic text', () => {
    expect(describeHttpError(httpError(400), 'create-vehicle')).toBe(GENERIC_400_TEXT);
  });

  it('describes a 403 when creating a vehicle with the creation text, distinct from the general text', () => {
    const message = describeHttpError(httpError(403, 'Forbidden by API'), 'create-vehicle');

    expect(message).toBe(CREATE_DENIED_TEXT);
    expect(message).not.toBe(WRITE_DENIED_TEXT);
    expect(message).not.toContain('Forbidden by API');
  });

  // Les autres statuts donnent le message générique, jamais le corps de l'API
  it.each([404, 409, 418, 500])(
    'returns exactly the generic message and never the API body for create-vehicle with status %i',
    (status: number) => {
      const message = describeHttpError(httpError(status, 'SQL boom'), 'create-vehicle');

      expect(message).toBe('Une erreur est survenue');
      expect(message).not.toContain('SQL boom');
    },
  );
});

describe('describeHttpError for create-user', () => {
  it('describes a validation failure on a 400 with the generic text', () => {
    expect(describeHttpError(httpError(400), 'create-user')).toBe(GENERIC_400_TEXT);
  });

  it('describes a 403 when creating a user with the creation text, distinct from the general text', () => {
    const message = describeHttpError(httpError(403, 'Forbidden by API'), 'create-user');

    expect(message).toBe(CREATE_DENIED_TEXT);
    expect(message).not.toBe(WRITE_DENIED_TEXT);
    expect(message).not.toContain('Forbidden by API');
  });

  // Le texte est fixe : le corps texte brut de l'API n'est jamais affiché
  it('describes an already used email on a 409, never the API body', () => {
    const message = describeHttpError(httpError(409, 'Email already exists'), 'create-user');

    expect(message).toBe(CREATE_USER_CONFLICT_TEXT);
    expect(message).not.toContain('Email already exists');
  });

  it.each([404, 418, 500])(
    'returns exactly the generic message and never the API body for create-user with status %i',
    (status: number) => {
      const message = describeHttpError(httpError(status, 'SQL boom'), 'create-user');

      expect(message).toBe('Une erreur est survenue');
      expect(message).not.toContain('SQL boom');
    },
  );
});

describe('describeHttpError for create-reservation', () => {
  it('describes a validation failure on a 400 with the generic text', () => {
    expect(describeHttpError(httpError(400), 'create-reservation')).toBe(GENERIC_400_TEXT);
  });

  // Le 403 ne révèle pas sa cause : même texte que le 404
  it('describes a 403 with the single not-found-or-denied text, not the creation text', () => {
    const message = describeHttpError(httpError(403, 'Forbidden by API'), 'create-reservation');

    expect(message).toBe(WRITE_DENIED_TEXT);
    expect(message).not.toBe(CREATE_DENIED_TEXT);
    expect(message).not.toContain('Forbidden by API');
  });

  it('describes a 404 with the single not-found-or-denied text, never the API body', () => {
    const message = describeHttpError(httpError(404, 'Vehicle not found'), 'create-reservation');

    expect(message).toBe(WRITE_DENIED_TEXT);
    expect(message).not.toContain('Vehicle not found');
  });

  it('describes an unavailable vehicle on a 409, never the API body', () => {
    const message = describeHttpError(
      httpError(409, 'Véhicule non disponible'),
      'create-reservation',
    );

    expect(message).toBe("Ce véhicule n'est pas disponible sur cette période.");
    expect(message).not.toContain('Véhicule non disponible');
  });

  it.each([0, 401, 418, 429, 500])(
    'returns exactly the generic message and never the API body for create-reservation with status %i',
    (status: number) => {
      const message = describeHttpError(httpError(status, 'SQL boom'), 'create-reservation');

      expect(message).toBe('Une erreur est survenue');
      expect(message).not.toContain('SQL boom');
    },
  );
});

describe('httpErrorContext', () => {
  it('lists 400, 403, 404 and 409 as handled for create-reservation and leaves the global statuses out', () => {
    const handled = httpErrorContext('create-reservation').get(HANDLED_STATUSES);

    for (const status of [400, 403, 404, 409]) {
      expect(handled).toContain(status);
    }
    for (const status of [0, 401, 429, 500]) {
      expect(handled).not.toContain(status);
    }
  });

  it('lists 400 and 403 as handled for create-vehicle and leaves the global statuses out', () => {
    const handled = httpErrorContext('create-vehicle').get(HANDLED_STATUSES);

    expect(handled).toContain(400);
    expect(handled).toContain(403);
    for (const status of [0, 401, 429, 500]) {
      expect(handled).not.toContain(status);
    }
  });

  it('lists 400, 403 and 409 as handled for create-user and leaves the global statuses out', () => {
    const handled = httpErrorContext('create-user').get(HANDLED_STATUSES);

    expect(handled).toContain(400);
    expect(handled).toContain(403);
    expect(handled).toContain(409);
    for (const status of [0, 401, 429, 500]) {
      expect(handled).not.toContain(status);
    }
  });

  // Seul le 403 est géré par l'écran, les autres statuts restent à l'intercepteur
  it('declares only 403 as handled for load-dashboard', () => {
    expect(httpErrorContext('load-dashboard').get(HANDLED_STATUSES)).toEqual([403]);
  });

  // Seul le 403 est géré par l'écran, les autres statuts restent à l'intercepteur
  it('declares only 403 as handled for load-reservations', () => {
    expect(httpErrorContext('load-reservations').get(HANDLED_STATUSES)).toEqual([403]);
  });

  // Seul le 403 est géré par l'écran, les autres statuts restent à l'intercepteur
  it('declares only 403 as handled for load-users', () => {
    expect(httpErrorContext('load-users').get(HANDLED_STATUSES)).toEqual([403]);
  });

  // Seuls 403, 404 et 409 ont un texte propre, les autres statuts restent à l'intercepteur
  it('lists 403, 404 and 409 as handled for delete-vehicle and leaves the global statuses out', () => {
    const handled = httpErrorContext('delete-vehicle').get(HANDLED_STATUSES);

    expect(handled).toContain(403);
    expect(handled).toContain(404);
    expect(handled).toContain(409);
    for (const status of [401, 429, 0, 500]) {
      expect(handled).not.toContain(status);
    }
  });

  // Seuls 403 et 404 sont gérés par la page de détail, les autres statuts restent à l'intercepteur
  it.each<HttpAction>(['load-vehicle', 'load-user', 'load-reservation'])(
    'declares exactly 403 and 404 as handled for %s',
    (action: HttpAction) => {
      expect(httpErrorContext(action).get(HANDLED_STATUSES)).toEqual([403, 404]);
    },
  );
});

const DETAIL_ACTIONS: HttpAction[] = ['load-vehicle', 'load-user', 'load-reservation'];
const NOT_FOUND_OR_FORBIDDEN_TEXT = 'Introuvable ou accès refusé.';

describe('describeHttpError for the detail page loads', () => {
  // Même texte pour 403 et 404 : on ne révèle pas si la ressource existe dans une autre entreprise
  it.each(DETAIL_ACTIONS)(
    'uses the same text for a 403 and a 404 when %s',
    (action: HttpAction) => {
      expect(describeHttpError(httpError(403), action)).toBe(NOT_FOUND_OR_FORBIDDEN_TEXT);
      expect(describeHttpError(httpError(404), action)).toBe(NOT_FOUND_OR_FORBIDDEN_TEXT);
    },
  );

  // Les autres statuts donnent le message générique, jamais le corps de l'API
  it.each(
    DETAIL_ACTIONS.flatMap((action: HttpAction): [HttpAction, number][] =>
      [0, 401, 409, 418, 429, 500].map((status: number): [HttpAction, number] => [action, status]),
    ),
  )(
    'returns exactly the generic message and never the API body for %s with status %i',
    (action: HttpAction, status: number) => {
      const message = describeHttpError(httpError(status, { message: 'SQL boom' }), action);

      expect(message).toBe('Une erreur est survenue');
      expect(message).not.toContain('SQL boom');
    },
  );
});

describe('describeHttpError for handover-reservation', () => {
  it('describes an invalid mileage on a 400', () => {
    expect(describeHttpError(httpError(400), 'handover-reservation')).toBe(
      "Le kilométrage de départ n'est pas valide.",
    );
  });

  // Le 403 ne révèle pas sa cause : même texte que le 404
  it('describes a 403 with the single not-found-or-denied text', () => {
    expect(describeHttpError(httpError(403), 'handover-reservation')).toBe(WRITE_DENIED_TEXT);
  });

  it('describes a 404 with the single not-found-or-denied text, never the API body', () => {
    const message = describeHttpError(httpError(404, 'Vehicle not found'), 'handover-reservation');

    expect(message).toBe(WRITE_DENIED_TEXT);
    expect(message).not.toContain('Vehicle not found');
  });

  it('describes an impossible handover on a 409, never the API body', () => {
    const message = describeHttpError(
      httpError(409, 'Véhicule non disponible'),
      'handover-reservation',
    );

    expect(message).toBe(
      "La remise des clés n'est plus possible dans l'état actuel de la réservation ou du véhicule.",
    );
    expect(message).not.toContain('Véhicule non disponible');
  });

  it('words the 403 and 404 identically and the 409 differently', () => {
    const [forbidden, notFound, conflict] = [403, 404, 409].map((status: number) =>
      describeHttpError(httpError(status), 'handover-reservation'),
    );

    expect(forbidden).toBe(notFound);
    expect(conflict).not.toBe(forbidden);
  });

  it.each([0, 401, 418, 429, 500])(
    'returns exactly the generic message and never the API body for handover-reservation with status %i',
    (status: number) => {
      const message = describeHttpError(httpError(status, 'SQL boom'), 'handover-reservation');

      expect(message).toBe('Une erreur est survenue');
      expect(message).not.toContain('SQL boom');
    },
  );
});

describe('describeHttpError for return-reservation', () => {
  it('describes a validation failure on a 400', () => {
    expect(describeHttpError(httpError(400), 'return-reservation')).toBe(
      "Les informations de retour n'ont pas pu être validées.",
    );
  });

  // Le 403 ne révèle pas sa cause : même texte que le 404
  it('describes a 403 with the single not-found-or-denied text', () => {
    expect(describeHttpError(httpError(403), 'return-reservation')).toBe(WRITE_DENIED_TEXT);
  });

  it('describes a 404 with the single not-found-or-denied text, never the API body', () => {
    const message = describeHttpError(
      httpError(404, 'Reservation not found'),
      'return-reservation',
    );

    expect(message).toBe(WRITE_DENIED_TEXT);
    expect(message).not.toContain('Reservation not found');
  });

  it('describes a reservation that cannot be closed on a 409, never the API body', () => {
    const message = describeHttpError(
      httpError(409, 'vehicle already returned'),
      'return-reservation',
    );

    expect(message).toBe(
      'Cette réservation ne peut plus être clôturée (annulée, déjà retournée ou clés non remises).',
    );
    expect(message).not.toContain('vehicle already returned');
  });

  it('words the 403 and 404 identically and the 409 differently', () => {
    const [forbidden, notFound, conflict] = [403, 404, 409].map((status: number) =>
      describeHttpError(httpError(status), 'return-reservation'),
    );

    expect(forbidden).toBe(notFound);
    expect(conflict).not.toBe(forbidden);
  });

  it.each([0, 401, 418, 429, 500])(
    'returns exactly the generic message and never the API body for return-reservation with status %i',
    (status: number) => {
      const message = describeHttpError(httpError(status, 'SQL boom'), 'return-reservation');

      expect(message).toBe('Une erreur est survenue');
      expect(message).not.toContain('SQL boom');
    },
  );
});

describe('describeHttpError for cancel-reservation', () => {
  it('describes a 403 with the single not-found-or-denied text', () => {
    expect(describeHttpError(httpError(403), 'cancel-reservation')).toBe(WRITE_DENIED_TEXT);
  });

  it('describes a 404 with the single not-found-or-denied text, never the API body', () => {
    const message = describeHttpError(
      httpError(404, 'Reservation not found'),
      'cancel-reservation',
    );

    expect(message).toBe(WRITE_DENIED_TEXT);
    expect(message).not.toContain('Reservation not found');
  });

  it('describes a reservation that cannot be cancelled on a 409, never the API body', () => {
    const message = describeHttpError(
      httpError(409, 'Véhicule remis : la réservation ne peut plus être annulée'),
      'cancel-reservation',
    );

    expect(message).toBe(
      'Cette réservation ne peut plus être annulée (véhicule déjà remis ou réservation déjà clôturée).',
    );
    expect(message).not.toContain('Véhicule remis');
  });

  it('words the 403 and 404 identically and the 409 differently', () => {
    const [forbidden, notFound, conflict] = [403, 404, 409].map((status: number) =>
      describeHttpError(httpError(status), 'cancel-reservation'),
    );

    expect(forbidden).toBe(notFound);
    expect(conflict).not.toBe(forbidden);
  });

  // Pas de texte propre au 400 : l'annulation n'a aucun corps à valider
  it.each([0, 400, 401, 418, 429, 500])(
    'returns exactly the generic message and never the API body for cancel-reservation with status %i',
    (status: number) => {
      const message = describeHttpError(httpError(status, 'SQL boom'), 'cancel-reservation');

      expect(message).toBe('Une erreur est survenue');
      expect(message).not.toContain('SQL boom');
    },
  );
});

describe('httpErrorContext for the reservation actions', () => {
  // 400, 403, 404 et 409 ont un texte propre ; 0 et 5xx restent à l'intercepteur
  it.each<HttpAction>(['handover-reservation', 'return-reservation'])(
    'declares exactly 400, 403, 404 and 409 as handled for %s',
    (action: HttpAction) => {
      expect(httpErrorContext(action).get(HANDLED_STATUSES)).toEqual([400, 403, 404, 409]);
    },
  );

  // Pas de 400 : l'annulation n'envoie aucun corps
  it('declares exactly 403, 404 and 409 as handled for cancel-reservation', () => {
    expect(httpErrorContext('cancel-reservation').get(HANDLED_STATUSES)).toEqual([403, 404, 409]);
  });
});

const DELETE_USER_CONFLICT_TEXT =
  "Cette action est impossible dans l'état actuel de l'utilisateur.";

describe('describeHttpError for delete-user', () => {
  // Le 403 ne révèle pas sa cause : même texte que le 404
  it('describes a 403 with the single not-found-or-denied text', () => {
    expect(describeHttpError(httpError(403), 'delete-user')).toBe(WRITE_DENIED_TEXT);
  });

  it('describes a 404 with the single not-found-or-denied text, never the API body', () => {
    const message = describeHttpError(httpError(404, 'User not found'), 'delete-user');

    expect(message).toBe(WRITE_DENIED_TEXT);
    expect(message).not.toContain('User not found');
  });

  // Le texte du 409 ne dit pas la cause (soi-même ou dernier administrateur)
  it('describes an impossible deletion on a 409 with a general text, never the API body', () => {
    const message = describeHttpError(
      httpError(409, 'Last admin cannot be disabled'),
      'delete-user',
    );

    expect(message).toBe(DELETE_USER_CONFLICT_TEXT);
    expect(message).not.toContain('Last admin');
  });

  it('words the 403 and 404 identically and the 409 differently', () => {
    const [forbidden, notFound, conflict] = [403, 404, 409].map((status: number) =>
      describeHttpError(httpError(status), 'delete-user'),
    );

    expect(forbidden).toBe(notFound);
    expect(conflict).not.toBe(forbidden);
  });

  it.each([0, 400, 401, 418, 422, 429, 500])(
    'returns exactly the generic message and never the API body for delete-user with status %i',
    (status: number) => {
      const message = describeHttpError(httpError(status, 'SQL boom'), 'delete-user');

      expect(message).toBe('Une erreur est survenue');
      expect(message).not.toContain('SQL boom');
    },
  );

  // 403, 404 et 409 ont un texte propre ; 0 et 5xx restent à l'intercepteur
  it('declares exactly 403, 404 and 409 as handled for delete-user', () => {
    expect(httpErrorContext('delete-user').get(HANDLED_STATUSES)).toEqual([403, 404, 409]);
  });
});

const UPDATE_USER_400_TEXT = "Les informations de l'utilisateur n'ont pas pu être validées.";
const UPDATE_USER_409_TEXT =
  "Cette modification est impossible dans l'état actuel de l'utilisateur.";

describe('describeHttpError for update-user', () => {
  it('describes a validation failure on a 400 with its own text, never the API body', () => {
    const message = describeHttpError(httpError(400, 'Cannot deserialize'), 'update-user');

    expect(message).toBe(UPDATE_USER_400_TEXT);
    expect(message).not.toBe(GENERIC_400_TEXT);
    expect(message).not.toContain('Cannot deserialize');
  });

  // Le texte du 409 ne dit pas la cause et diffère de celui de la suppression
  it('describes an impossible modification on a 409, never the API body', () => {
    const message = describeHttpError(httpError(409, 'Last admin locked'), 'update-user');

    expect(message).toBe(UPDATE_USER_409_TEXT);
    expect(message).not.toBe(describeHttpError(httpError(409), 'delete-user'));
    expect(message).not.toContain('Last admin');
  });

  it.each([0, 401, 418, 422, 429, 500])(
    'returns exactly the generic message and never the API body for update-user with status %i',
    (status: number) => {
      const message = describeHttpError(httpError(status, 'SQL boom'), 'update-user');

      expect(message).toBe('Une erreur est survenue');
      expect(message).not.toContain('SQL boom');
    },
  );

  // 400, 403, 404 et 409 ont un texte propre ; 0 et 5xx restent à l'intercepteur
  it('declares exactly 400, 403, 404 and 409 as handled for update-user', () => {
    expect(httpErrorContext('update-user').get(HANDLED_STATUSES)).toEqual([400, 403, 404, 409]);
  });
});

const UPDATE_VEHICLE_400_TEXT = "Les informations du véhicule n'ont pas pu être validées.";
const STATUS_422_TEXT =
  "Ce changement de statut n'est pas possible dans l'état actuel du véhicule.";

describe('describeHttpError for update-vehicle', () => {
  it('describes a validation failure on a 400 with its own text, never the API body', () => {
    const message = describeHttpError(httpError(400, 'Cannot deserialize'), 'update-vehicle');

    expect(message).toBe(UPDATE_VEHICLE_400_TEXT);
    expect(message).not.toBe(GENERIC_400_TEXT);
    expect(message).not.toContain('Cannot deserialize');
  });

  // Le 403 ne révèle pas sa cause : même texte que le 404
  it('describes a 403 with the single not-found-or-denied text', () => {
    expect(describeHttpError(httpError(403), 'update-vehicle')).toBe(WRITE_DENIED_TEXT);
  });

  it('describes a 404 with the single not-found-or-denied text, never the API body', () => {
    const message = describeHttpError(httpError(404, 'Vehicle not found'), 'update-vehicle');

    expect(message).toBe(WRITE_DENIED_TEXT);
    expect(message).not.toContain('Vehicle not found');
  });

  it.each([0, 401, 409, 418, 422, 429, 500])(
    'returns exactly the generic message and never the API body for update-vehicle with status %i',
    (status: number) => {
      const message = describeHttpError(httpError(status, 'SQL boom'), 'update-vehicle');

      expect(message).toBe('Une erreur est survenue');
      expect(message).not.toContain('SQL boom');
    },
  );
});

describe('describeHttpError for update-vehicle-status', () => {
  // Le 403 ne révèle pas sa cause : même texte que le 404
  it('describes a 403 with the single not-found-or-denied text', () => {
    expect(describeHttpError(httpError(403), 'update-vehicle-status')).toBe(WRITE_DENIED_TEXT);
  });

  it('describes a 404 with the single not-found-or-denied text, never the API body', () => {
    const message = describeHttpError(httpError(404, 'Vehicle not found'), 'update-vehicle-status');

    expect(message).toBe(WRITE_DENIED_TEXT);
    expect(message).not.toContain('Vehicle not found');
  });

  it('describes an impossible status change on a 422, never the API body', () => {
    const message = describeHttpError(
      httpError(422, 'Vehicle is reserved'),
      'update-vehicle-status',
    );

    expect(message).toBe(STATUS_422_TEXT);
    expect(message).not.toBe(WRITE_DENIED_TEXT);
    expect(message).not.toContain('Vehicle is reserved');
  });

  // Pas de texte propre au 400 : le statut est choisi par des boutons, pas saisi
  it.each([0, 400, 401, 409, 418, 429, 500])(
    'returns exactly the generic message and never the API body for update-vehicle-status with status %i',
    (status: number) => {
      const message = describeHttpError(httpError(status, 'SQL boom'), 'update-vehicle-status');

      expect(message).toBe('Une erreur est survenue');
      expect(message).not.toContain('SQL boom');
    },
  );
});

const SEARCH_ACTIONS: [HttpAction, string][] = [
  ['search-vehicles', "Vous n'avez pas accès à la recherche de véhicules."],
  ['search-drivers', "Vous n'avez pas accès à la recherche de conducteurs."],
  ['search-agents', "Vous n'avez pas accès à la recherche d'agents."],
];

describe('describeHttpError for the search actions', () => {
  // Le 403 ne révèle pas sa cause : texte d'action général
  it.each(SEARCH_ACTIONS)(
    'describes a 403 for %s with its own text',
    (action: HttpAction, text: string) => {
      const message = describeHttpError(httpError(403, 'Forbidden by API'), action);

      expect(message).toBe(text);
      expect(message).not.toContain('Forbidden by API');
    },
  );

  it('words the 403 differently for each search action', () => {
    const texts = SEARCH_ACTIONS.map(([action]: [HttpAction, string]) =>
      describeHttpError(httpError(403), action),
    );

    expect(new Set(texts).size).toBe(3);
  });

  // Les autres statuts donnent le message générique, jamais le corps de l'API
  it.each(
    SEARCH_ACTIONS.flatMap(([action]: [HttpAction, string]): [HttpAction, number][] =>
      [0, 400, 401, 404, 418, 429, 500].map((status: number): [HttpAction, number] => [
        action,
        status,
      ]),
    ),
  )(
    'returns exactly the generic message and never the API body for %s with status %i',
    (action: HttpAction, status: number) => {
      const message = describeHttpError(httpError(status, { message: 'SQL boom' }), action);

      expect(message).toBe('Une erreur est survenue');
      expect(message).not.toContain('SQL boom');
    },
  );

  // Seul le 403 est géré par le sélecteur, les autres statuts restent à l'intercepteur
  it.each(SEARCH_ACTIONS)('declares exactly 403 as handled for %s', (action: HttpAction) => {
    expect(httpErrorContext(action).get(HANDLED_STATUSES)).toEqual([403]);
  });
});

describe('httpErrorContext for the vehicle write actions', () => {
  // 400, 403 et 404 ont un texte propre ; 0 et 5xx restent à l'intercepteur
  it('declares exactly 400, 403 and 404 as handled for update-vehicle', () => {
    expect(httpErrorContext('update-vehicle').get(HANDLED_STATUSES)).toEqual([400, 403, 404]);
  });

  // 403, 404 et 422 ont un texte propre ; 0 et 5xx restent à l'intercepteur
  it('declares exactly 403, 404 and 422 as handled for update-vehicle-status', () => {
    expect(httpErrorContext('update-vehicle-status').get(HANDLED_STATUSES)).toEqual([
      403, 404, 422,
    ]);
  });
});

const LOAD_SESSIONS_TEXT = 'Impossible de charger vos sessions.';

describe('describeHttpError for the sessions actions', () => {
  // Panne du serveur : l'écran affiche son propre message à la place du toast global
  it.each([500, 502, 503, 504])(
    'describes a %i when loading the sessions with the load text, never the API body',
    (status: number) => {
      const message = describeHttpError(httpError(status, 'SQL boom'), 'load-sessions');

      expect(message).toBe(LOAD_SESSIONS_TEXT);
      expect(message).not.toContain('SQL boom');
    },
  );

  // 502/504 : réponse de nginx sans API, gérée par l'écran comme le 500
  it.each([502, 504])('treats a %i as handled for load-sessions', (status: number) => {
    const error = httpError(status, 'SQL boom');

    expect(isHandledHttpError(error, 'load-sessions')).toBe(true);
    expect(describeHttpError(error, 'load-sessions')).toBe(LOAD_SESSIONS_TEXT);
  });

  // Le 403 ne révèle pas sa cause : même texte que le 404
  it.each([403, 404])(
    'describes a %i when revoking one session with the single not-found-or-denied text',
    (status: number) => {
      const message = describeHttpError(httpError(status, 'Session not found'), 'revoke-session');

      expect(message).toBe(WRITE_DENIED_TEXT);
      expect(message).not.toContain('Session not found');
    },
  );

  it('describes a 403 when revoking the other sessions with the single not-found-or-denied text', () => {
    const message = describeHttpError(httpError(403, 'Forbidden by API'), 'revoke-other-sessions');

    expect(message).toBe(WRITE_DENIED_TEXT);
    expect(message).not.toContain('Forbidden by API');
  });

  it('declares exactly 500, 502, 503 and 504 as handled for load-sessions', () => {
    expect(httpErrorContext('load-sessions').get(HANDLED_STATUSES)).toEqual([500, 502, 503, 504]);
  });

  it('declares exactly 403 and 404 as handled for revoke-session', () => {
    expect(httpErrorContext('revoke-session').get(HANDLED_STATUSES)).toEqual([403, 404]);
  });

  it('declares exactly 403 as handled for revoke-other-sessions', () => {
    expect(httpErrorContext('revoke-other-sessions').get(HANDLED_STATUSES)).toEqual([403]);
  });
});
