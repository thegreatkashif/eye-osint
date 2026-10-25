"""Add artifact metadata to evidence records."""

from alembic import op
import sqlalchemy as sa

revision = "0002_evidence_artifacts"
down_revision = "0001_cases_evidence"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "evidence",
        sa.Column("artifact_path", sa.Text(), nullable=True),
    )
    op.add_column(
        "evidence",
        sa.Column("content_type", sa.String(length=255), nullable=True),
    )
    op.add_column(
        "evidence",
        sa.Column("size_bytes", sa.Integer(), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("evidence", "size_bytes")
    op.drop_column("evidence", "content_type")
    op.drop_column("evidence", "artifact_path")
