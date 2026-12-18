from .db import Session, seed
with Session() as db: seed(db)
